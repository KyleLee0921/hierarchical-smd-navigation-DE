import {
  DEFAULT_STATE_HEIGHT,
  DEFAULT_STATE_WIDTH,
  type LocalRegionLayout,
  type Point,
  type RegionDisplayMode,
  type RegionNode,
  type StateMachineDocument,
  type StateNode,
  type TransitionEdge,
} from '../types/graph';

const REGION_EXPAND_MARGIN = 24;
const DEFAULT_COLLAPSED_RADIUS = 36;

function clonePoint(p: Point): Point {
  return { x: p.x, y: p.y };
}

function cloneLocalLayout(layout: LocalRegionLayout): LocalRegionLayout {
  return {
    version: 1,
    nodes: Object.fromEntries(Object.entries(layout.nodes).map(([id, box]) => [id, { ...box }])),
    regions: Object.fromEntries(Object.entries(layout.regions).map(([id, box]) => [id, { ...box }])),
    edgeWaypoints: Object.fromEntries(
      Object.entries(layout.edgeWaypoints).map(([id, pts]) => [id, pts.map(clonePoint)]),
    ),
  };
}

function cloneDocument(doc: StateMachineDocument): StateMachineDocument {
  return {
    schemaVersion: doc.schemaVersion,
    layoutApplied: doc.layoutApplied,
    nodes: doc.nodes.map((n) => ({ ...n })),
    edges: doc.edges.map((e) => ({
      ...e,
      labelOffset: e.labelOffset ? clonePoint(e.labelOffset) : undefined,
      waypoints: e.waypoints.map(clonePoint),
    })),
    regions: doc.regions.map((r) => ({
      ...r,
      collapsedPosition: r.collapsedPosition ? clonePoint(r.collapsedPosition) : undefined,
      localLayout: r.localLayout ? cloneLocalLayout(r.localLayout) : undefined,
    })),
    navigation: doc.navigation
      ? {
          version: 1,
          ...(doc.navigation.activeWindowId ? { activeWindowId: doc.navigation.activeWindowId } : {}),
          windows: Object.fromEntries(
            Object.entries(doc.navigation.windows).map(([winId, state]) => [
              winId,
              {
                ...state,
                viewport: { ...state.viewport },
                modeOverrides: { ...state.modeOverrides },
              },
            ]),
          ),
        }
      : undefined,
    metadata: doc.metadata ? { ...doc.metadata } : undefined,
  };
}

export function resolveRegionDisplayMode(
  region: Pick<RegionNode, 'collapsed' | 'displayMode'>,
): RegionDisplayMode {
  return region.displayMode ?? (region.collapsed ? 'collapsed' : 'expanded');
}

/**
 * Expands ancestor regions just enough to keep a moved node or proxy inside them,
 * without touching any other node's coordinates.
 */
function ensureEnclosingRegions(
  doc: StateMachineDocument,
  startRegionId: string | null,
  bounds: { x: number; y: number; width: number; height: number },
): void {
  const regionMap = new Map<string, RegionNode>(doc.regions.map((r) => [r.id, r]));
  let currentId = startRegionId;
  let childMinX = bounds.x;
  let childMinY = bounds.y;
  let childMaxX = bounds.x + bounds.width;
  let childMaxY = bounds.y + bounds.height;

  const visited = new Set<string>();
  while (currentId && !visited.has(currentId)) {
    visited.add(currentId);
    const region = regionMap.get(currentId);
    if (!region || resolveRegionDisplayMode(region) === 'collapsed') {
      break;
    }

    const reqMinX = childMinX - REGION_EXPAND_MARGIN;
    const reqMinY = childMinY - REGION_EXPAND_MARGIN;
    const reqMaxX = childMaxX + REGION_EXPAND_MARGIN;
    const reqMaxY = childMaxY + REGION_EXPAND_MARGIN;

    const curMaxX = region.x + region.width;
    const curMaxY = region.y + region.height;

    const nextMinX = Math.min(region.x, reqMinX);
    const nextMinY = Math.min(region.y, reqMinY);
    const nextMaxX = Math.max(curMaxX, reqMaxX);
    const nextMaxY = Math.max(curMaxY, reqMaxY);

    region.x = nextMinX;
    region.y = nextMinY;
    region.width = nextMaxX - nextMinX;
    region.height = nextMaxY - nextMinY;

    childMinX = region.x;
    childMinY = region.y;
    childMaxX = region.x + region.width;
    childMaxY = region.y + region.height;
    currentId = region.parentId;
  }
}

/**
 * Computes and stores relative local coordinates for each submachine region
 * so local arrangements are preserved independently of screen/viewport coordinates.
 */
export function snapshotLocalLayouts(doc: StateMachineDocument): StateMachineDocument {
  const regionById = new Map<string, RegionNode>(doc.regions.map((r) => [r.id, r]));
  const nodeById = new Map<string, StateNode>(doc.nodes.map((n) => [n.id, n]));

  const belongsToSubtree = (regionId: string | null, ancestorId: string): boolean => {
    let cur = regionId;
    const seen = new Set<string>();
    while (cur && !seen.has(cur)) {
      if (cur === ancestorId) return true;
      seen.add(cur);
      cur = regionById.get(cur)?.parentId ?? null;
    }
    return false;
  };

  return {
    ...doc,
    regions: doc.regions.map((region) => {
      const nodes: LocalRegionLayout['nodes'] = {};
      for (const n of doc.nodes) {
        if (belongsToSubtree(n.regionId, region.id)) {
          nodes[n.id] = {
            x: n.x - region.x,
            y: n.y - region.y,
            width: n.width,
            height: n.height,
          };
        }
      }

      const regions: LocalRegionLayout['regions'] = {};
      for (const child of doc.regions) {
        if (child.id !== region.id && belongsToSubtree(child.parentId, region.id)) {
          regions[child.id] = {
            x: child.x - region.x,
            y: child.y - region.y,
            width: child.width,
            height: child.height,
          };
        }
      }

      const edgeWaypoints: LocalRegionLayout['edgeWaypoints'] = {};
      for (const edge of doc.edges) {
        const src = nodeById.get(edge.source);
        const tgt = nodeById.get(edge.target);
        if (
          src &&
          tgt &&
          belongsToSubtree(src.regionId, region.id) &&
          belongsToSubtree(tgt.regionId, region.id)
        ) {
          edgeWaypoints[edge.id] = edge.waypoints.map((pt) => ({
            x: pt.x - region.x,
            y: pt.y - region.y,
          }));
        }
      }

      return {
        ...region,
        submachineId: region.submachineId ?? region.id,
        localLayout: {
          version: 1,
          nodes,
          regions,
          edgeWaypoints,
        },
      };
    }),
  };
}

/**
 * Moves a single node (or a collapsed/compact submachine proxy) to top-left (x, y).
 * Never moves other nodes or triggers global relayout.
 */
export function moveNode(
  doc: StateMachineDocument,
  nodeId: string,
  x: number,
  y: number,
): StateMachineDocument {
  const next = cloneDocument(doc);
  const target = next.nodes.find((n) => n.id === nodeId);
  if (target) {
    target.x = x;
    target.y = y;
    ensureEnclosingRegions(next, target.regionId, target);
    return snapshotLocalLayouts(next);
  }

  const proxyRegion = next.regions.find((r) => r.id === nodeId);
  if (proxyRegion) {
    proxyRegion.collapsedPosition = {
      x: x + DEFAULT_STATE_WIDTH / 2,
      y: y + DEFAULT_STATE_HEIGHT / 2,
    };
    ensureEnclosingRegions(next, proxyRegion.parentId, {
      x,
      y,
      width: DEFAULT_STATE_WIDTH,
      height: DEFAULT_STATE_HEIGHT,
    });
    return snapshotLocalLayouts(next);
  }

  throw new Error(`Node not found: ${nodeId}`);
}

/**
 * Updates waypoints for an edge without altering its semantic source or target.
 */
export function updateEdgeWaypoints(
  doc: StateMachineDocument,
  edgeId: string,
  waypoints: Point[],
): StateMachineDocument {
  const next = cloneDocument(doc);
  const edge = next.edges.find((e) => e.id === edgeId);
  if (!edge) {
    throw new Error(`Edge not found: ${edgeId}`);
  }
  edge.waypoints = waypoints.map(clonePoint);
  return snapshotLocalLayouts(next);
}

/**
 * Updates presentation-only label position for an edge without mutating endpoints.
 */
export function updateEdgeLabelPosition(
  doc: StateMachineDocument,
  edgeId: string,
  position: Point,
): StateMachineDocument {
  const next = cloneDocument(doc);
  const edge = next.edges.find((e) => e.id === edgeId);
  if (!edge) {
    throw new Error(`Edge not found: ${edgeId}`);
  }
  edge.labelOffset = clonePoint(position);
  return next;
}

/**
 * Adds a user-created state node to the Underlying Graph.
 */
export function addNode(
  doc: StateMachineDocument,
  node: Omit<StateNode, 'isUserCreated'>,
): StateMachineDocument {
  if (doc.nodes.some((n) => n.id === node.id)) {
    throw new Error(`Duplicate node id: ${node.id}`);
  }
  if (doc.regions.some((r) => r.id === node.id)) {
    throw new Error(`Node id collides with existing region id: ${node.id}`);
  }
  if (node.regionId !== null && !doc.regions.some((r) => r.id === node.regionId)) {
    throw new Error(`Region not found for node ${node.id}: ${node.regionId}`);
  }
  const next = cloneDocument(doc);
  const created: StateNode = {
    ...node,
    isUserCreated: true,
  };
  next.nodes.push(created);
  ensureEnclosingRegions(next, created.regionId, created);
  return snapshotLocalLayouts(next);
}

/**
 * Adds a user-created transition edge between two existing nodes.
 */
export function addEdge(
  doc: StateMachineDocument,
  edge: Omit<TransitionEdge, 'isUserCreated'>,
): StateMachineDocument {
  if (doc.edges.some((e) => e.id === edge.id)) {
    throw new Error(`Duplicate edge id: ${edge.id}`);
  }
  if (!doc.nodes.some((n) => n.id === edge.source)) {
    throw new Error(`Edge source node not found: ${edge.source}`);
  }
  if (!doc.nodes.some((n) => n.id === edge.target)) {
    throw new Error(`Edge target node not found: ${edge.target}`);
  }
  const next = cloneDocument(doc);
  next.edges.push({
    ...edge,
    waypoints: edge.waypoints.map(clonePoint),
    isUserCreated: true,
  });
  return snapshotLocalLayouts(next);
}

/**
 * Updates a submachine region's display mode without modifying any node/edge semantics
 * or triggering layout regeneration.
 */
export function setRegionDisplayMode(
  doc: StateMachineDocument,
  regionId: string,
  mode: RegionDisplayMode,
): StateMachineDocument {
  const next = cloneDocument(doc);
  const region = next.regions.find((r) => r.id === regionId);
  if (!region) {
    throw new Error(`Region not found: ${regionId}`);
  }

  region.displayMode = mode;
  region.collapsed = mode === 'collapsed';

  if (mode === 'collapsed' || mode === 'compact') {
    if (!region.collapsedPosition) {
      region.collapsedPosition = {
        x: region.x + region.width / 2,
        y: region.y + region.height / 2,
      };
    }
    if (region.collapsedRadius === undefined) {
      region.collapsedRadius = DEFAULT_COLLAPSED_RADIUS;
    }
  }

  return next;
}

/**
 * Toggles collapse/expand state for a region (compatibility wrapper around setRegionDisplayMode).
 */
export function toggleRegionCollapse(
  doc: StateMachineDocument,
  regionId: string,
  collapsed?: boolean,
): StateMachineDocument {
  const existing = doc.regions.find((r) => r.id === regionId);
  if (!existing) {
    throw new Error(`Region not found: ${regionId}`);
  }
  const nextMode: RegionDisplayMode =
    collapsed !== undefined
      ? collapsed
        ? 'collapsed'
        : 'expanded'
      : resolveRegionDisplayMode(existing) === 'collapsed'
        ? 'expanded'
        : 'collapsed';
  return setRegionDisplayMode(doc, regionId, nextMode);
}
