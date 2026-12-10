import type {
  Point,
  RegionNode,
  LocalLayoutSnapshot,
  SubmachineDisplayMode,
  StateMachineDocument,
  StateNode,
  TransitionEdge,
} from '../types/graph';

const REGION_EXPAND_MARGIN = 24;
const DEFAULT_COLLAPSED_RADIUS = 36;
const DEFAULT_SUBMACHINE_WIDTH = 120;
const DEFAULT_SUBMACHINE_HEIGHT = 50;

function clonePoint(p: Point): Point {
  return { x: p.x, y: p.y };
}

function cloneDocument(doc: StateMachineDocument, recapture = false): StateMachineDocument {
  return {
    schemaVersion: doc.schemaVersion,
    layoutApplied: doc.layoutApplied,
    nodes: doc.nodes.map((n) => ({ ...n })),
    edges: doc.edges.map((e) => ({
      ...e,
      waypoints: e.waypoints.map(clonePoint),
    })),
    regions: doc.regions.map((r) => ({
      ...r,
      collapsedPosition: r.collapsedPosition ? clonePoint(r.collapsedPosition) : undefined,
      localLayout: !recapture && r.localLayout ? {
        version: 1,
        nodes: Object.fromEntries(Object.entries(r.localLayout.nodes).map(([id, box]) => [id, { ...box }])),
        regions: Object.fromEntries(Object.entries(r.localLayout.regions).map(([id, box]) => [id, { ...box }])),
        transitions: Object.fromEntries(Object.entries(r.localLayout.transitions).map(([id, points]) => [id, points.map(clonePoint)])),
      } : undefined,
    })),
    presentation: doc.presentation ? {
      version: 1,
      ...(doc.presentation.activeViewId ? { activeViewId: doc.presentation.activeViewId } : {}),
      views: Object.fromEntries(Object.entries(doc.presentation.views).map(([id, view]) => [id, {
        ...view,
        viewport: { ...view.viewport },
        displayOverrides: { ...view.displayOverrides },
      }])),
    } : undefined,
    metadata: doc.metadata ? { ...doc.metadata } : undefined,
  };
}

/**
 * Expands ancestor regions just enough to keep a moved node or collapsed child circle
 * inside them, without touching any other node's coordinates.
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
    if (!region) {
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
 * Moves a single node (or a collapsed region's proxy node) to top-left (x, y).
 * Never moves other nodes or triggers global relayout.
 */
export function moveNode(
  doc: StateMachineDocument,
  nodeId: string,
  x: number,
  y: number,
): StateMachineDocument {
  const next = cloneDocument(doc, true);
  const target = next.nodes.find((n) => n.id === nodeId);
  if (target) {
    target.x = x;
    target.y = y;
    ensureEnclosingRegions(next, target.regionId, target);
    return captureLocalLayouts(next);
  }

  const collapsedRegion = next.regions.find((r) => r.id === nodeId);
  if (collapsedRegion) {
    collapsedRegion.collapsedPosition = {
      x: x + DEFAULT_SUBMACHINE_WIDTH / 2,
      y: y + DEFAULT_SUBMACHINE_HEIGHT / 2,
    };
    ensureEnclosingRegions(next, collapsedRegion.parentId, {
      x,
      y,
      width: DEFAULT_SUBMACHINE_WIDTH,
      height: DEFAULT_SUBMACHINE_HEIGHT,
    });
    return captureLocalLayouts(next);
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
  const next = cloneDocument(doc, true);
  const edge = next.edges.find((e) => e.id === edgeId);
  if (!edge) {
    throw new Error(`Edge not found: ${edgeId}`);
  }
  edge.waypoints = waypoints.map(clonePoint);
  return captureLocalLayouts(next);
}

export function moveEdgeLabel(doc: StateMachineDocument, edgeId: string, position: Point): StateMachineDocument {
  if (!doc.edges.some(edge => edge.id === edgeId)) throw new Error(`Edge not found: ${edgeId}`);
  return { ...doc, edges: doc.edges.map(edge => edge.id === edgeId ? { ...edge, labelPosition: clonePoint(position) } : edge) };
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
  const next = cloneDocument(doc, true);
  const created: StateNode = {
    ...node,
    isUserCreated: true,
  };
  next.nodes.push(created);
  ensureEnclosingRegions(next, created.regionId, created);
  return captureLocalLayouts(next);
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
  const next = cloneDocument(doc, true);
  next.edges.push({
    ...edge,
    waypoints: edge.waypoints.map(clonePoint),
    isUserCreated: true,
  });
  return captureLocalLayouts(next);
}

/**
 * Toggles collapse/expand state for a region.
 *
 * CRITICAL INVARIANTS:
 * - Never deletes internal nodes, sub-regions, or internal edges from UnderlyingGraph.
 * - Never modifies any other node's coordinates.
 * - Never overwrites original edge source/target or waypoints.
 */
export function toggleRegionCollapse(
  doc: StateMachineDocument,
  regionId: string,
  collapsed?: boolean,
): StateMachineDocument {
  const next = cloneDocument(doc);
  const region = next.regions.find((r) => r.id === regionId);
  if (!region) {
    throw new Error(`Region not found: ${regionId}`);
  }

  const targetMode: SubmachineDisplayMode = collapsed !== undefined
    ? (collapsed ? 'collapsed' : 'expanded')
    : (getRegionDisplayMode(region) === 'collapsed' ? 'expanded' : 'collapsed');
  region.displayMode = targetMode;
  region.collapsed = targetMode === 'collapsed';

  if (targetMode === 'collapsed') {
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

export function getRegionDisplayMode(region: Pick<RegionNode, 'collapsed' | 'displayMode'>): SubmachineDisplayMode {
  return region.displayMode ?? (region.collapsed ? 'collapsed' : 'expanded');
}

export function setRegionDisplayMode(
  doc: StateMachineDocument,
  regionId: string,
  mode: SubmachineDisplayMode,
): StateMachineDocument {
  const next = cloneDocument(doc);
  const region = next.regions.find((item) => item.id === regionId);
  if (!region) throw new Error(`Region not found: ${regionId}`);
  region.displayMode = mode;
  region.collapsed = mode === 'collapsed';
  if (mode === 'collapsed' || mode === 'compact') {
    if (!region.collapsedPosition) {
      region.collapsedPosition = { x: region.x + region.width / 2, y: region.y + region.height / 2 };
    }
    region.collapsedRadius ??= DEFAULT_COLLAPSED_RADIUS;
  }
  return next;
}

/** Captures each submachine's layout in coordinates relative to its own boundary. */
export function captureLocalLayouts(doc: StateMachineDocument): StateMachineDocument {
  const regionsById = new Map(doc.regions.map((region) => [region.id, region]));
  const layouts = new Map<string, LocalLayoutSnapshot>(doc.regions.map(r => [r.id, {
    version: 1 as const,
    nodes: Object.create(null),
    regions: Object.create(null),
    transitions: Object.create(null),
  }]));
  // Visit actual ancestors only. The previous nested scans searched the entire
  // node list twice per edge per region on each pointer move.
  const chains = new Map<string | null, RegionNode[]>([[null, []]]);
  function chain(id: string | null): RegionNode[] {
    const cached = chains.get(id);
    if (cached) return cached;
    const result: RegionNode[] = [];
    const seen = new Set<string>();
    let next = id;
    while (next && !seen.has(next)) {
      seen.add(next);
      const parent = regionsById.get(next);
      if (!parent) break;
      result.push(parent);
      next = parent.parentId;
    }
    chains.set(id, result);
    return result;
  }
  function relative(box: StateNode | RegionNode, owner: RegionNode) {
    return { x: box.x - owner.x, y: box.y - owner.y, width: box.width, height: box.height };
  }
  for (const region of doc.regions) {
    for (const owner of chain(region.parentId)) layouts.get(owner.id)!.regions[region.id] = relative(region, owner);
  }
  const owners = new Map(doc.nodes.map(node => [node.id, chain(node.regionId)]));
  for (const node of doc.nodes) {
    for (const owner of owners.get(node.id)!) layouts.get(owner.id)!.nodes[node.id] = relative(node, owner);
  }
  for (const edge of doc.edges) {
    const source = owners.get(edge.source) ?? [];
    const target = owners.get(edge.target) ?? [];
    for (let i = 1; i <= Math.min(source.length, target.length); i++) {
      const owner = source[source.length - i];
      if (owner !== target[target.length - i]) break;
      layouts.get(owner.id)!.transitions[edge.id] = edge.waypoints.map(p => ({ x: p.x - owner.x, y: p.y - owner.y }));
    }
  }
  return { ...doc, regions: doc.regions.map(r => ({ ...r, submachineId: r.submachineId ?? r.id, localLayout: layouts.get(r.id)! })) };
}
