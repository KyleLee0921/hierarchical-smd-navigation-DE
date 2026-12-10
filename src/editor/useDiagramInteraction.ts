/**
 * Pointer, keyboard and menu behaviour of the canvas. All document changes go
 * through `backend` or ./editorActions; nothing here ever runs a layout.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { DiagramViewState, Point, StateMachineDocument, SubmachineDisplayMode, VisibleGraph } from '../types/graph';
import { backend } from './backend';
import type { CanvasHandlers } from './DiagramCanvas';
import { createState, createTransition, dragNode, insertAt, removeAt, replaceAt } from './editorActions';
import {
  boxContains,
  contentBoxes,
  drawEdges,
  distanceToBoxBoundary,
  fitViewport,
  modelPoint,
  nearestSegmentIndex,
  nearestRegionBoundary,
  screenToWorld,
  zoomAt,
  type Viewport,
} from './geometry';

export type Mode = 'select' | 'add-state' | 'add-transition';

export type Selection =
  | { type: 'node'; id: string }
  | { type: 'edge'; id: string; waypoint: number | null }
  | { type: 'region'; id: string };

export interface ContextMenu {
  /** Canvas-relative screen position. */
  x: number;
  y: number;
  regionId: string;
  displayMode: SubmachineDisplayMode;
}

export type ContextAction = 'collapse' | 'expand' | 'fade' | 'hide' | 'restore' | 'compact' | 'expand-full' | 'open-window';

export interface DiagramInteractionOptions {
  initialView?: DiagramViewState;
  focusedSubmachineId?: string;
  persistView?: (view: DiagramViewState) => void;
  onOpenSubmachine?: (regionId: string) => void;
  onShowExternalConnectionsChange?: (show: boolean) => void;
}

// `start` is in client coordinates. Edits are applied to the document captured
// when the drag began, so intermediate positions leave no trace.
type Drag = { start: Point; view: Viewport; moved: boolean } & (
  | { kind: 'pan' }
  | { kind: 'node'; id: string; origin: Point; transformScale: number; doc: StateMachineDocument }
  | { kind: 'region-proxy'; id: string; origin: Point; transformScale: number; doc: StateMachineDocument }
  | { kind: 'edge-label'; edgeId: string; origin: Point; transformScale: number; doc: StateMachineDocument }
  | { kind: 'waypoint'; edgeId: string; index: number; waypoints: Point[]; transformScale: number; doc: StateMachineDocument }
);

const DRAG_THRESHOLD = 3;
const EMPTY_GRAPH: VisibleGraph = { nodes: [], edges: [], regions: [] };

export function useDiagramInteraction(
  doc: StateMachineDocument | null,
  setDoc: (doc: StateMachineDocument) => void,
  notify: (message: string) => void,
  options: DiagramInteractionOptions = {},
) {
  const svgRef = useRef<SVGSVGElement>(null);
  const drag = useRef<Drag | null>(null);
  const draggingDocRef = useRef(false);
  const [isDragging, setIsDragging] = useState(false);
  const [viewport, setViewport] = useState<Viewport>(options.initialView?.viewport ?? { x: 0, y: 0, scale: 1 });
  const [mode, setModeState] = useState<Mode>('select');
  const [pendingSource, setPendingSource] = useState<string | null>(null);
  const [selection, setSelection] = useState<Selection | null>(null);
  const [menu, setMenu] = useState<ContextMenu | null>(null);
  const [hierarchyDepth, setHierarchyDepthState] = useState<1 | 2 | 3>(options.initialView?.hierarchyDepth ?? 3);
  const [displayOverrides, setDisplayOverrides] = useState<Record<string, SubmachineDisplayMode>>(options.initialView?.displayOverrides ?? {});
  const [focusedSubmachineId, setFocusedSubmachineId] = useState(options.initialView?.focusedSubmachineId ?? options.focusedSubmachineId);
  const [showExternalConnections, setShowExternalConnections] = useState(options.initialView?.showExternalConnections ?? true);
  const graph = useMemo(() => (doc ? backend.projectVisibleGraph(doc, {
    hierarchyDepth,
    displayOverrides,
    focusedSubmachineId,
    showExternalConnections,
  }) : EMPTY_GRAPH), [doc, hierarchyDepth, displayOverrides, focusedSubmachineId, showExternalConnections]);
  const viewState: DiagramViewState = {
    viewport,
    hierarchyDepth,
    focusedSubmachineId,
    showExternalConnections,
    displayOverrides,
  };
  const focusCanvas = () => svgRef.current?.focus();
  const projectionOptions = { hierarchyDepth, displayOverrides, focusedSubmachineId, showExternalConnections };

  useEffect(() => options.persistView?.(viewState), [options.persistView, viewport, hierarchyDepth, focusedSubmachineId, showExternalConnections, displayOverrides]);

  const setHierarchyDepth = useCallback((depth: 1 | 2 | 3) => {
    setHierarchyDepthState(depth);
    setSelection(null);
    setPendingSource(null);
    // Explicit depth commands replace local manual modes, not the shared document.
    const byId = new Map(doc?.regions.map((region) => [region.id, region]) ?? []);
    const overrides: Record<string, SubmachineDisplayMode> = Object.create(null);
    for (const region of byId.values()) {
      let level = 1;
      for (let parent = region.parentId; parent && parent !== focusedSubmachineId; parent = byId.get(parent)?.parentId ?? null) level++;
      overrides[region.id] = level >= depth ? 'collapsed' : 'expanded';
    }
    setDisplayOverrides(overrides);
    setMenu(null);
  }, [doc, focusedSubmachineId]);

  const setViewState = useCallback((view: DiagramViewState) => {
    setViewport(view.viewport);
    setHierarchyDepthState(view.hierarchyDepth);
    setDisplayOverrides(view.displayOverrides ?? {});
    setShowExternalConnections(view.showExternalConnections ?? true);
    setFocusedSubmachineId(view.focusedSubmachineId);
  }, []);

  const setMode = useCallback((next: Mode) => {
    setModeState(next);
    setPendingSource(null);
    setMenu(null);
  }, []);

  const reset = useCallback(() => {
    drag.current = null;
    draggingDocRef.current = false;
    setIsDragging(false);
    setMode('select');
    setSelection(null);
  }, [setMode]);

  const fitToView = useCallback((target: StateMachineDocument, view?: DiagramViewState) => {
    const rect = svgRef.current?.getBoundingClientRect();
    if (!rect) return;
    setViewport(fitViewport(contentBoxes(backend.projectVisibleGraph(target, view ?? projectionOptions)), rect.width, rect.height));
  }, [hierarchyDepth, displayOverrides, focusedSubmachineId, showExternalConnections]);

  const deleteWaypoint = useCallback(
    (edgeId: string, index: number) => {
      const drawn = drawEdges(graph).find((item) => item.edge.id === edgeId);
      if (!doc || !drawn || drawn.edge.isRedirected) return;
      setDoc(backend.updateEdgeWaypoints(doc, edgeId, removeAt(drawn.waypoints, index).map(p => modelPoint(p, drawn.edge.coordinateTransform))));
      setSelection({ type: 'edge', id: edgeId, waypoint: null });
    },
    [doc, graph, setDoc],
  );

  // Drags are tracked on window so they continue outside the canvas. (Pointer
  // capture would retarget the click/dblclick events that edges rely on.)
  useEffect(() => {
    const apply = (event: PointerEvent) => {
      const current = drag.current;
      if (!current) return;
      const dx = event.clientX - current.start.x;
      const dy = event.clientY - current.start.y;
      if (!current.moved && Math.hypot(dx, dy) < DRAG_THRESHOLD) return;
      current.moved = true;
      if (current.kind === 'pan') {
        setViewport({ ...current.view, x: current.view.x + dx, y: current.view.y + dy });
        return;
      }
      if (!draggingDocRef.current) {
        draggingDocRef.current = true;
        setIsDragging(true);
      }
      const moved = (point: Point, scale = current.view.scale) => ({ x: point.x + dx / scale, y: point.y + dy / scale });
      if (current.kind === 'node') {
        const to = moved(current.origin, current.view.scale * current.transformScale);
        setDoc(dragNode(current.doc, current.id, to.x, to.y));
      } else if (current.kind === 'region-proxy') {
        const to = moved(current.origin, current.view.scale * current.transformScale);
        setDoc(backend.moveNode(current.doc, current.id, to.x, to.y));
      } else if (current.kind === 'edge-label') {
        const to = moved(current.origin, current.view.scale * current.transformScale);
        setDoc(backend.moveEdgeLabel(current.doc, current.edgeId, to));
      } else {
        const waypoints = replaceAt(current.waypoints, current.index, moved(current.waypoints[current.index], current.view.scale * current.transformScale));
        setDoc(backend.updateEdgeWaypoints(current.doc, current.edgeId, waypoints));
      }
    };
    const finish = (event: PointerEvent) => {
      apply(event);
      drag.current = null;
      if (draggingDocRef.current) {
        draggingDocRef.current = false;
        setIsDragging(false);
      }
    };
    const abort = () => {
      drag.current = null;
      if (draggingDocRef.current) {
        draggingDocRef.current = false;
        setIsDragging(false);
      }
    };
    window.addEventListener('pointermove', apply);
    window.addEventListener('pointerup', finish);
    window.addEventListener('pointercancel', abort);
    window.addEventListener('blur', abort);
    return () => {
      window.removeEventListener('pointermove', apply);
      window.removeEventListener('pointerup', finish);
      window.removeEventListener('pointercancel', abort);
      window.removeEventListener('blur', abort);
    };
  }, [setDoc]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target;
      if (target instanceof HTMLElement && (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))) return;
      const svg = svgRef.current;
      const canvasHasFocus = Boolean(svg && (document.activeElement === svg || (document.activeElement instanceof Node && svg.contains(document.activeElement))));
      if (canvasHasFocus && event.ctrlKey && !event.altKey && !event.metaKey && ['+', '=', '-', '_'].includes(event.key)) {
        event.preventDefault();
        const rect = svg!.getBoundingClientRect();
        const anchor = { x: rect.width / 2, y: rect.height / 2 };
        setViewport((view) => zoomAt(view, anchor, event.key === '-' || event.key === '_' ? 1 / 1.2 : 1.2));
        return;
      }
      if (canvasHasFocus && !event.ctrlKey && !event.altKey && !event.metaKey && ['1', '2', '3'].includes(event.key)) {
        event.preventDefault();
        setHierarchyDepth(Number(event.key) as 1 | 2 | 3);
        return;
      }
      if (event.key === 'Escape') {
        if (menu) focusCanvas();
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
  }, [selection, deleteWaypoint, reset, setHierarchyDepth, menu]);

  // React registers wheel listeners as passive, which cannot stop page scroll/zoom.
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const rect = svg.getBoundingClientRect();
      const anchor = { x: event.clientX - rect.left, y: event.clientY - rect.top };
      setMenu(null);
      const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? rect.height : 1;
      setViewport((view) => zoomAt(view, anchor, Math.exp(-event.deltaY * unit * 0.0015)));
    };
    svg.addEventListener('wheel', onWheel, { passive: false });
    return () => svg.removeEventListener('wheel', onWheel);
  }, []);

  const canvasPoint = (event: { clientX: number; clientY: number }): Point => {
    const rect = svgRef.current!.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  };

  const dragStart = (event: { clientX: number; clientY: number }) => ({
    start: { x: event.clientX, y: event.clientY },
    view: viewport,
    moved: false,
  });

  const showRegionMenu = (event: { clientX: number; clientY: number }, regionId: string, displayMode?: SubmachineDisplayMode) => {
    const region = doc?.regions.find((item) => item.id === regionId);
    if (!region) return;
    setMenu({
      ...canvasPoint(event),
      regionId,
      displayMode: displayMode ?? region.displayMode ?? (region.collapsed ? 'collapsed' : 'expanded'),
    });
  };

  // Edge hit paths and labels can lie over an enclosure. Resolve its menu
  // geometrically even when the event target is not the enclosure itself.
  const nearestMenuBoundary = (point: Point) => {
    const tolerance = 6 / viewport.scale;
    const boundary = nearestRegionBoundary(graph.regions, point, tolerance);
    let nearest = boundary ? { id: boundary.id, mode: boundary.displayMode, distance: distanceToBoxBoundary(boundary, point) } : null;
    for (const node of graph.nodes) {
      if (node.kind !== 'compact-region' && node.kind !== 'collapsed-region') continue;
      const distance = distanceToBoxBoundary(node, point);
      if (distance <= tolerance && (!nearest || distance < nearest.distance)) {
        nearest = { id: node.sourceRegionId ?? node.id, mode: node.displayMode, distance };
      }
    }
    return nearest;
  };

  const handlers: CanvasHandlers = {
    onBackgroundPointerDown(event) {
      if (event.button !== 0) return;
      focusCanvas();
      setMenu(null);
      if (mode === 'add-state' && doc) {
        const point = screenToWorld(viewport, canvasPoint(event));
        if (graph.regions.some(r => r.displayMode === 'hidden' && boxContains(r, point))) {
          notify('請先恢復子機內容，再新增狀態。');
          return;
        }
        const created = createState(doc, point, graph, focusedSubmachineId);
        setDoc(created.doc);
        setSelection({ type: 'node', id: created.id });
        setMode('select');
        return;
      }
      if (mode === 'select') {
        const boundary = nearestRegionBoundary(graph.regions, screenToWorld(viewport, canvasPoint(event)), 6 / viewport.scale);
        if (boundary) {
          setSelection({ type: 'region', id: boundary.id });
          return;
        }
      }
      setSelection(null);
      drag.current = { kind: 'pan', ...dragStart(event) };
    },

    onBackgroundContextMenu(event) {
      event.preventDefault();
      const world = screenToWorld(viewport, canvasPoint(event));
      const region = nearestMenuBoundary(world);
      if (region) {
        showRegionMenu(event, region.id, region.mode);
        return;
      }
      setMenu(null);
    },

    onNodePointerDown(event, node) {
      if (event.button !== 0 || !doc) return;
      event.stopPropagation();
      focusCanvas();
      setMenu(null);
      if (node.kind === 'external-placeholder' || node.kind === 'boundary-proxy') return;
      if (mode === 'add-state') return;
      if (mode === 'add-transition') {
        if (node.kind === 'collapsed-region' || node.kind === 'compact-region') {
          notify('收合的區域不能當連線端點，請先展開再點內部節點。');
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
      drag.current =
        node.kind === 'state'
          ? {
              kind: 'node', id: node.id,
              origin: modelPoint(node, node.coordinateTransform),
              transformScale: node.coordinateTransform?.scale ?? 1,
              doc, ...dragStart(event),
            }
          : {
              kind: 'region-proxy',
              id: node.sourceRegionId ?? node.id,
              origin: modelPoint(node, node.coordinateTransform),
              transformScale: node.coordinateTransform?.scale ?? 1,
              doc,
              ...dragStart(event),
            };
    },

    onNodeContextMenu(event, node) {
      event.preventDefault();
      event.stopPropagation();
      const point = screenToWorld(viewport, canvasPoint(event));
      const boundary = nearestMenuBoundary(point);
      const proxy = node.kind === 'collapsed-region' || node.kind === 'compact-region';
      if (boundary) {
        showRegionMenu(event, boundary.id, boundary.mode);
        return;
      }
      if (proxy) {
        showRegionMenu(event, node.sourceRegionId ?? node.id, node.displayMode);
      } else {
        setMenu(null);
      }
    },

    onEdgePointerDown(event, edge) {
      // In the "add" modes the click falls through to the canvas.
      if (event.button !== 0 || mode !== 'select') return;
      event.stopPropagation();
      focusCanvas();
      setMenu(null);
      setSelection({ type: 'edge', id: edge.id, waypoint: null });
      if (edge.isRedirected) notify('這是收合後改接的連線，展開區域後才能編輯路徑。');
    },

    onEdgeDoubleClick(event, edge) {
      event.stopPropagation();
      const drawn = drawEdges(graph).find((item) => item.edge.id === edge.id);
      // Editing a redirected edge would overwrite the path Expand has to restore.
      if (!doc || !drawn || mode !== 'select' || edge.isRedirected) return;
      const point = screenToWorld(viewport, canvasPoint(event));
      const index = nearestSegmentIndex(drawn.points, point);
      const waypoints = drawn.waypoints.map(p => modelPoint(p, edge.coordinateTransform));
      setDoc(backend.updateEdgeWaypoints(doc, edge.id, insertAt(waypoints, index, modelPoint(point, edge.coordinateTransform))));
      setSelection({ type: 'edge', id: edge.id, waypoint: index });
    },

    onEdgeLabelPointerDown(event, edge, displayPosition) {
      if (event.button !== 0 || !doc || mode !== 'select' || !edge.label) return;
      if (edge.isRedirected) { event.stopPropagation(); notify('展開區域後才能編輯原始連線標籤。'); return; }
      event.stopPropagation();
      focusCanvas();
      const transform = edge.coordinateTransform ?? { scale: 1, x: 0, y: 0 };
      const origin = modelPoint(displayPosition, transform);
      setMenu(null);
      setSelection({ type: 'edge', id: edge.id, waypoint: null });
      drag.current = { kind: 'edge-label', edgeId: edge.id, origin, transformScale: transform.scale, doc, ...dragStart(event) };
    },

    onWaypointPointerDown(event, edge, waypoints, index) {
      if (event.button !== 0 || !doc) return;
      event.stopPropagation();
      focusCanvas();
      setMenu(null);
      setSelection({ type: 'edge', id: edge.id, waypoint: index });
      const transform = edge.coordinateTransform ?? { scale: 1, x: 0, y: 0 };
      const modelWaypoints = waypoints.map(p => modelPoint(p, transform));
      drag.current = { kind: 'waypoint', edgeId: edge.id, index, waypoints: modelWaypoints, transformScale: transform.scale, doc, ...dragStart(event) };
    },

    onWaypointContextMenu(event, edge, index) {
      event.preventDefault();
      event.stopPropagation();
      deleteWaypoint(edge.id, index);
    },
  };

  const runMenuAction = (action: ContextAction) => {
    if (!doc || !menu) return;
    focusCanvas();
    const modeByAction: Partial<Record<ContextAction, SubmachineDisplayMode>> = {
      collapse: 'collapsed',
      expand: 'expanded',
      fade: 'faded',
      hide: 'hidden',
      restore: 'expanded',
      compact: 'compact',
      'expand-full': 'expanded',
    };
    if (action === 'open-window') {
      options.onOpenSubmachine?.(menu.regionId);
      setMenu(null);
      return;
    }
    const targetMode = modeByAction[action];
    if (targetMode) {
      const region = doc.regions.find((item) => item.id === menu.regionId);
      if (region) setDisplayOverrides((current) => ({ ...current, [region.id]: targetMode }));
    }
    setSelection(null);
    setMode('select');
    setMenu(null);
  };

  const toggleExternalConnections = () => {
    setShowExternalConnections((current) => {
      options.onShowExternalConnectionsChange?.(!current);
      return !current;
    });
  };

  const zoomBy = (factor: number) => {
    const rect = svgRef.current?.getBoundingClientRect();
    if (rect) setViewport(view => zoomAt(view, { x: rect.width / 2, y: rect.height / 2 }, factor));
    focusCanvas();
  };

  return {
    zoomBy,
    dismissMenu: () => setMenu(null),
    svgRef,
    graph,
    viewport,
    isDragging,
    mode,
    setMode,
    pendingSource,
    selection,
    menu,
    runMenuAction,
    viewState,
    setViewState,
    setHierarchyDepth,
    toggleExternalConnections,
    focusedSubmachineId,
    showExternalConnections,
    handlers,
    fitToView,
    reset,
  };
}
