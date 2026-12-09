/**
 * Pointer, keyboard, viewport, hierarchy-depth, and context-menu controller for the canvas.
 * All document mutations flow through `backend` or `./editorActions`; nothing here triggers layout.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  Point,
  RegionDisplayMode,
  StateMachineDocument,
  VisibleGraph,
  WindowNavigationState,
} from '../types/graph';
import { backend } from './backend';
import type { CanvasHandlers } from './DiagramCanvas';
import { createState, createTransition, dragNode, insertAt, removeAt, replaceAt } from './editorActions';
import {
  contentBoxes,
  distanceToRectPerimeter,
  drawEdges,
  fitViewport,
  hitTestRegionBoundary,
  nearestSegmentIndex,
  screenToWorld,
  zoomAt,
  type Viewport,
} from './geometry';

export type Mode = 'select' | 'add-state' | 'add-transition';

export type Selection =
  | { type: 'node'; id: string }
  | { type: 'edge'; id: string; waypoint: number | null }
  | { type: 'region'; id: string };

export interface ContextMenuState {
  /** Canvas-relative screen position. */
  x: number;
  y: number;
  regionId: string;
  displayMode: RegionDisplayMode;
}

export type SubmachineMenuCommand =
  | 'collapse'
  | 'expand'
  | 'fade'
  | 'hide'
  | 'restore'
  | 'compact'
  | 'open-window';

export interface InteractionHooks {
  initialNavigation?: WindowNavigationState;
  onNavigationChange?: (state: WindowNavigationState) => void;
  onOpenSubmachineWindow?: (regionId: string) => void;
}

type DragSession = { start: Point; view: Viewport; moved: boolean } & (
  | { kind: 'pan' }
  | { kind: 'node'; id: string; origin: Point; localScale: number; doc: StateMachineDocument }
  | { kind: 'proxy'; id: string; origin: Point; localScale: number; doc: StateMachineDocument }
  | { kind: 'edge-label'; edgeId: string; origin: Point; localScale: number; doc: StateMachineDocument }
  | { kind: 'waypoint'; edgeId: string; index: number; waypoints: Point[]; localScale: number; doc: StateMachineDocument }
);

const DRAG_THRESHOLD_PX = 3;
const BOUNDARY_HIT_TOLERANCE_PX = 6;
const KEYBOARD_ZOOM_FACTOR = 1.2;
const EMPTY_GRAPH: VisibleGraph = { nodes: [], edges: [], regions: [] };

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return (
    target.isContentEditable ||
    target.tagName === 'INPUT' ||
    target.tagName === 'TEXTAREA' ||
    target.tagName === 'SELECT'
  );
}

export function useDiagramInteraction(
  doc: StateMachineDocument | null,
  setDoc: (doc: StateMachineDocument) => void,
  notify: (message: string) => void,
  hooks: InteractionHooks = {},
) {
  const svgRef = useRef<SVGSVGElement>(null);
  const dragRef = useRef<DragSession | null>(null);
  const draggingDocRef = useRef(false);

  const [isDragging, setIsDragging] = useState(false);
  const [viewport, setViewport] = useState<Viewport>(
    hooks.initialNavigation?.viewport ?? { x: 0, y: 0, scale: 1 },
  );
  const [hierarchyDepth, setHierarchyDepthRaw] = useState<1 | 2 | 3>(
    hooks.initialNavigation?.hierarchyDepth ?? 3,
  );
  const [focusRegionId, setFocusRegionId] = useState<string | null>(
    hooks.initialNavigation?.focusRegionId ?? null,
  );
  const [showExternalConnections, setShowExternalConnections] = useState<boolean>(
    hooks.initialNavigation?.showExternalConnections ?? true,
  );
  const [modeOverrides, setModeOverrides] = useState<Record<string, RegionDisplayMode>>(
    hooks.initialNavigation?.modeOverrides ?? {},
  );

  const [mode, setModeState] = useState<Mode>('select');
  const [pendingSource, setPendingSource] = useState<string | null>(null);
  const [selection, setSelection] = useState<Selection | null>(null);
  const [menu, setMenu] = useState<ContextMenuState | null>(null);

  const navigationState: WindowNavigationState = useMemo(
    () => ({
      viewport,
      hierarchyDepth,
      focusRegionId,
      showExternalConnections,
      modeOverrides,
    }),
    [viewport, hierarchyDepth, focusRegionId, showExternalConnections, modeOverrides],
  );

  const graph = useMemo(
    () =>
      doc
        ? backend.projectVisibleGraph(doc, {
            hierarchyDepth,
            modeOverrides,
            focusRegionId,
            showExternalConnections,
          })
        : EMPTY_GRAPH,
    [doc, hierarchyDepth, modeOverrides, focusRegionId, showExternalConnections],
  );

  useEffect(() => {
    hooks.onNavigationChange?.(navigationState);
  }, [hooks.onNavigationChange, navigationState]);

  const focusCanvas = () => svgRef.current?.focus();

  const setHierarchyDepth = useCallback(
    (depth: 1 | 2 | 3) => {
      setHierarchyDepthRaw(depth);
      // Explicit depth selection overrides local manual display choices for this window
      // without changing viewport zoom/pan or mutating the underlying model.
      const byId = new Map(doc?.regions.map((r) => [r.id, r]) ?? []);
      const nextOverrides: Record<string, RegionDisplayMode> = {};
      for (const region of byId.values()) {
        if (focusRegionId && region.id === focusRegionId) continue;
        let relLevel = 1;
        let parent = region.parentId;
        const seen = new Set<string>();
        while (parent && parent !== focusRegionId && !seen.has(parent)) {
          seen.add(parent);
          relLevel++;
          parent = byId.get(parent)?.parentId ?? null;
        }
        nextOverrides[region.id] = relLevel >= depth ? 'collapsed' : 'expanded';
      }
      setModeOverrides(nextOverrides);
      setMenu(null);
    },
    [doc, focusRegionId],
  );

  const applyNavigationState = useCallback((next: WindowNavigationState) => {
    setViewport(next.viewport);
    setHierarchyDepthRaw(next.hierarchyDepth);
    setFocusRegionId(next.focusRegionId ?? null);
    setShowExternalConnections(next.showExternalConnections ?? true);
    setModeOverrides(next.modeOverrides ?? {});
  }, []);

  const setMode = useCallback((next: Mode) => {
    setModeState(next);
    setPendingSource(null);
    setMenu(null);
  }, []);

  const reset = useCallback(() => {
    dragRef.current = null;
    draggingDocRef.current = false;
    setIsDragging(false);
    setMode('select');
    setSelection(null);
  }, [setMode]);

  const fitToView = useCallback(
    (target: StateMachineDocument, nav?: WindowNavigationState) => {
      const rect = svgRef.current?.getBoundingClientRect();
      if (!rect) return;
      const ctx = nav ?? navigationState;
      const projected = backend.projectVisibleGraph(target, {
        hierarchyDepth: ctx.hierarchyDepth,
        modeOverrides: ctx.modeOverrides,
        focusRegionId: ctx.focusRegionId,
        showExternalConnections: ctx.showExternalConnections,
      });
      setViewport(fitViewport(contentBoxes(projected), rect.width, rect.height));
    },
    [navigationState],
  );

  const deleteWaypoint = useCallback(
    (edgeId: string, index: number) => {
      const drawn = drawEdges(graph).find((item) => item.edge.id === edgeId);
      if (!doc || !drawn || drawn.edge.isRedirected) return;
      const tf = drawn.edge.originTransform ?? { scale: 1, tx: 0, ty: 0 };
      const modelWaypoints = drawn.waypoints.map((wp) => ({
        x: (wp.x - tf.tx) / tf.scale,
        y: (wp.y - tf.ty) / tf.scale,
      }));
      setDoc(backend.updateEdgeWaypoints(doc, edgeId, removeAt(modelWaypoints, index)));
      setSelection({ type: 'edge', id: edgeId, waypoint: null });
    },
    [doc, graph, setDoc],
  );

  useEffect(() => {
    const applyMove = (event: PointerEvent) => {
      const current = dragRef.current;
      if (!current) return;
      const dx = event.clientX - current.start.x;
      const dy = event.clientY - current.start.y;
      if (!current.moved && Math.hypot(dx, dy) < DRAG_THRESHOLD_PX) return;
      current.moved = true;

      if (current.kind === 'pan') {
        setViewport({ ...current.view, x: current.view.x + dx, y: current.view.y + dy });
        return;
      }

      if (!draggingDocRef.current) {
        draggingDocRef.current = true;
        setIsDragging(true);
      }

      const denom = current.view.scale * current.localScale;
      const shift = (pt: Point): Point => ({ x: pt.x + dx / denom, y: pt.y + dy / denom });

      if (current.kind === 'node') {
        const nextPt = shift(current.origin);
        setDoc(dragNode(current.doc, current.id, nextPt.x, nextPt.y));
      } else if (current.kind === 'proxy') {
        const nextPt = shift(current.origin);
        setDoc(backend.moveNode(current.doc, current.id, nextPt.x, nextPt.y));
      } else if (current.kind === 'edge-label') {
        const nextPt = shift(current.origin);
        setDoc(backend.updateEdgeLabelPosition(current.doc, current.edgeId, nextPt));
      } else {
        const updated = replaceAt(current.waypoints, current.index, shift(current.waypoints[current.index]));
        setDoc(backend.updateEdgeWaypoints(current.doc, current.edgeId, updated));
      }
    };

    const finish = (event: PointerEvent) => {
      applyMove(event);
      dragRef.current = null;
      if (draggingDocRef.current) {
        draggingDocRef.current = false;
        setIsDragging(false);
      }
    };

    const cancel = () => {
      dragRef.current = null;
      if (draggingDocRef.current) {
        draggingDocRef.current = false;
        setIsDragging(false);
      }
    };

    window.addEventListener('pointermove', applyMove);
    window.addEventListener('pointerup', finish);
    window.addEventListener('pointercancel', cancel);
    return () => {
      window.removeEventListener('pointermove', applyMove);
      window.removeEventListener('pointerup', finish);
      window.removeEventListener('pointercancel', cancel);
    };
  }, [setDoc]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (isEditableElement(event.target)) return;
      const svg = svgRef.current;
      const canvasFocused = Boolean(
        svg &&
          (document.activeElement === svg ||
            (document.activeElement instanceof Node && svg.contains(document.activeElement))),
      );

      if (
        canvasFocused &&
        event.ctrlKey &&
        !event.altKey &&
        !event.metaKey &&
        ['+', '=', '-', '_'].includes(event.key)
      ) {
        event.preventDefault();
        const rect = svg!.getBoundingClientRect();
        const center = { x: rect.width / 2, y: rect.height / 2 };
        const factor =
          event.key === '-' || event.key === '_' ? 1 / KEYBOARD_ZOOM_FACTOR : KEYBOARD_ZOOM_FACTOR;
        setViewport((view) => zoomAt(view, center, factor));
        return;
      }

      if (
        canvasFocused &&
        !event.ctrlKey &&
        !event.altKey &&
        !event.metaKey &&
        (event.key === '1' || event.key === '2' || event.key === '3')
      ) {
        event.preventDefault();
        setHierarchyDepth(Number(event.key) as 1 | 2 | 3);
        return;
      }

      if (event.key === 'Escape') {
        reset();
      } else if (
        (event.key === 'Delete' || event.key === 'Backspace') &&
        selection?.type === 'edge' &&
        selection.waypoint !== null
      ) {
        event.preventDefault();
        deleteWaypoint(selection.id, selection.waypoint);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selection, deleteWaypoint, reset, setHierarchyDepth]);

  // Non-passive wheel listener to zoom diagram smoothly at pointer without browser page zoom/scroll.
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const rect = svg.getBoundingClientRect();
      const anchor = { x: event.clientX - rect.left, y: event.clientY - rect.top };
      setMenu(null);
      setViewport((view) => zoomAt(view, anchor, Math.exp(-event.deltaY * 0.0015)));
    };
    svg.addEventListener('wheel', onWheel, { passive: false });
    return () => svg.removeEventListener('wheel', onWheel);
  }, []);

  const toCanvasPoint = (event: { clientX: number; clientY: number }): Point => {
    const rect = svgRef.current!.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  };

  const makeDragBase = (event: { clientX: number; clientY: number }) => ({
    start: { x: event.clientX, y: event.clientY },
    view: viewport,
    moved: false,
  });

  const openRegionMenu = (
    event: { clientX: number; clientY: number },
    regionId: string,
    displayMode: RegionDisplayMode,
  ) => {
    setMenu({
      ...toCanvasPoint(event),
      regionId,
      displayMode,
    });
  };

  /**
   * Finds the nearest clickable submachine boundary (expanded/faded/hidden region border
   * or compact/collapsed proxy outline) within screen tolerance.
   */
  const findNearestSubmachineBoundary = (worldPt: Point) => {
    const tol = BOUNDARY_HIT_TOLERANCE_PX / viewport.scale;
    const hitRegion = hitTestRegionBoundary(graph.regions, worldPt, tol);
    let best: { id: string; mode: RegionDisplayMode; distance: number } | null = hitRegion
      ? {
          id: hitRegion.id,
          mode: hitRegion.displayMode,
          distance: distanceToRectPerimeter(hitRegion, worldPt),
        }
      : null;

    for (const node of graph.nodes) {
      if (node.kind !== 'collapsed-region' && node.kind !== 'compact-region') continue;
      const dist = distanceToRectPerimeter(node, worldPt);
      if (dist <= tol && (!best || dist < best.distance)) {
        best = {
          id: node.sourceRegionId ?? node.id,
          mode: node.displayMode ?? (node.kind === 'compact-region' ? 'compact' : 'collapsed'),
          distance: dist,
        };
      }
    }
    return best;
  };

  const handlers: CanvasHandlers = {
    onBackgroundPointerDown(event) {
      if (event.button !== 0) return;
      focusCanvas();
      setMenu(null);
      const worldPt = screenToWorld(viewport, toCanvasPoint(event));

      if (mode === 'add-state' && doc) {
        const created = createState(doc, worldPt);
        setDoc(created.doc);
        setSelection({ type: 'node', id: created.id });
        setMode('select');
        return;
      }

      if (mode === 'select') {
        const boundary = hitTestRegionBoundary(
          graph.regions,
          worldPt,
          BOUNDARY_HIT_TOLERANCE_PX / viewport.scale,
        );
        if (boundary) {
          setSelection({ type: 'region', id: boundary.id });
          return;
        }
      }

      setSelection(null);
      dragRef.current = { kind: 'pan', ...makeDragBase(event) };
    },

    onBackgroundContextMenu(event) {
      event.preventDefault();
      const worldPt = screenToWorld(viewport, toCanvasPoint(event));
      const hit = findNearestSubmachineBoundary(worldPt);
      if (hit) {
        setSelection({ type: 'region', id: hit.id });
        openRegionMenu(event, hit.id, hit.mode);
      } else {
        setMenu(null);
      }
    },

    onNodePointerDown(event, node) {
      if (event.button !== 0 || !doc) return;
      event.stopPropagation();
      focusCanvas();
      setMenu(null);

      if (node.kind === 'external-ref' || node.kind === 'hidden-boundary') return;
      if (mode === 'add-state') return;

      if (mode === 'add-transition') {
        if (node.kind === 'collapsed-region' || node.kind === 'compact-region') {
          notify('收合或精簡區域不能當連線端點，請先展開再點內部節點。');
        } else if (!pendingSource) {
          setPendingSource(node.id);
        } else {
          const created = createTransition(doc, pendingSource, node.id);
          setDoc(created.doc);
          setSelection({ type: 'edge', id: created.id, waypoint: null });
          setMode('select');
        }
        return;
      }

      setSelection({ type: 'node', id: node.id });
      const tf = node.originTransform ?? { scale: 1, tx: 0, ty: 0 };
      const modelOrigin = {
        x: (node.x - tf.tx) / tf.scale,
        y: (node.y - tf.ty) / tf.scale,
      };
      dragRef.current =
        node.kind === 'state'
          ? {
              kind: 'node',
              id: node.id,
              origin: modelOrigin,
              localScale: tf.scale,
              doc,
              ...makeDragBase(event),
            }
          : {
              kind: 'proxy',
              id: node.sourceRegionId ?? node.id,
              origin: modelOrigin,
              localScale: tf.scale,
              doc,
              ...makeDragBase(event),
            };
    },

    onNodeContextMenu(event, node) {
      event.preventDefault();
      event.stopPropagation();
      const worldPt = screenToWorld(viewport, toCanvasPoint(event));
      const hit = findNearestSubmachineBoundary(worldPt);
      if (hit) {
        openRegionMenu(event, hit.id, hit.mode);
        return;
      }
      if (node.kind === 'collapsed-region' || node.kind === 'compact-region') {
        openRegionMenu(
          event,
          node.sourceRegionId ?? node.id,
          node.displayMode ?? (node.kind === 'compact-region' ? 'compact' : 'collapsed'),
        );
      } else {
        setMenu(null);
      }
    },

    onEdgePointerDown(event, edge) {
      if (event.button !== 0 || mode !== 'select') return;
      event.stopPropagation();
      focusCanvas();
      setMenu(null);
      setSelection({ type: 'edge', id: edge.id, waypoint: null });
      if (edge.isRedirected) notify('這是跨邊界重定向連線，展開區域後才能編輯原始路徑。');
    },

    onEdgeDoubleClick(event, edge) {
      event.stopPropagation();
      const drawn = drawEdges(graph).find((item) => item.edge.id === edge.id);
      if (!doc || !drawn || mode !== 'select' || edge.isRedirected) return;
      const worldPt = screenToWorld(viewport, toCanvasPoint(event));
      const idx = nearestSegmentIndex(drawn.points, worldPt);
      const tf = edge.originTransform ?? { scale: 1, tx: 0, ty: 0 };
      const modelPt = { x: (worldPt.x - tf.tx) / tf.scale, y: (worldPt.y - tf.ty) / tf.scale };
      const modelWaypoints = drawn.waypoints.map((wp) => ({
        x: (wp.x - tf.tx) / tf.scale,
        y: (wp.y - tf.ty) / tf.scale,
      }));
      setDoc(backend.updateEdgeWaypoints(doc, edge.id, insertAt(modelWaypoints, idx, modelPt)));
      setSelection({ type: 'edge', id: edge.id, waypoint: idx });
    },

    onEdgeLabelPointerDown(event, edge, displayPosition) {
      if (event.button !== 0 || !doc || mode !== 'select' || !edge.label) return;
      event.stopPropagation();
      if (edge.isRedirected) {
        notify('展開區域後才能移動原始連線標籤。');
        return;
      }
      focusCanvas();
      setMenu(null);
      setSelection({ type: 'edge', id: edge.id, waypoint: null });
      const tf = edge.originTransform ?? { scale: 1, tx: 0, ty: 0 };
      const origin = {
        x: (displayPosition.x - tf.tx) / tf.scale,
        y: (displayPosition.y - tf.ty) / tf.scale,
      };
      dragRef.current = {
        kind: 'edge-label',
        edgeId: edge.id,
        origin,
        localScale: tf.scale,
        doc,
        ...makeDragBase(event),
      };
    },

    onWaypointPointerDown(event, edge, waypoints, index) {
      if (event.button !== 0 || !doc) return;
      event.stopPropagation();
      focusCanvas();
      setMenu(null);
      setSelection({ type: 'edge', id: edge.id, waypoint: index });
      const tf = edge.originTransform ?? { scale: 1, tx: 0, ty: 0 };
      const modelWaypoints = waypoints.map((wp) => ({
        x: (wp.x - tf.tx) / tf.scale,
        y: (wp.y - tf.ty) / tf.scale,
      }));
      dragRef.current = {
        kind: 'waypoint',
        edgeId: edge.id,
        index,
        waypoints: modelWaypoints,
        localScale: tf.scale,
        doc,
        ...makeDragBase(event),
      };
    },

    onWaypointContextMenu(event, edge, index) {
      event.preventDefault();
      event.stopPropagation();
      deleteWaypoint(edge.id, index);
    },
  };

  const executeMenuCommand = (command: SubmachineMenuCommand) => {
    if (!doc || !menu) return;
    if (command === 'open-window') {
      hooks.onOpenSubmachineWindow?.(menu.regionId);
      setMenu(null);
      return;
    }
    const modeMap: Record<Exclude<SubmachineMenuCommand, 'open-window'>, RegionDisplayMode> = {
      collapse: 'collapsed',
      expand: 'expanded',
      fade: 'faded',
      hide: 'hidden',
      restore: 'expanded',
      compact: 'compact',
    };
    const nextMode = modeMap[command];
    setModeOverrides((prev) => ({ ...prev, [menu.regionId]: nextMode }));
    setSelection(null);
    setMode('select');
    setMenu(null);
  };

  const toggleExternalConnections = () => {
    setShowExternalConnections((prev) => !prev);
  };

  return {
    svgRef,
    graph,
    viewport,
    isDragging,
    mode,
    setMode,
    pendingSource,
    selection,
    menu,
    executeMenuCommand,
    navigationState,
    applyNavigationState,
    setHierarchyDepth,
    focusRegionId,
    showExternalConnections,
    toggleExternalConnections,
    handlers,
    fitToView,
    reset,
  };
}
