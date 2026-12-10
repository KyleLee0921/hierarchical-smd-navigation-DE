import type {
  Point, ProjectionOptions, RegionNode, StateMachineDocument, StateNode,
  SubmachineDisplayMode, VisibleGraph, VisibleNode,
} from '../types/graph';
import { getRegionDisplayMode } from './graphModel';

type Transform = NonNullable<VisibleNode['coordinateTransform']>;
type Box = Point & { width: number; height: number };
interface Scope {
  /** Only ancestors within the current window, outermost first. */
  path: string[];
  barrier?: string;
  transform?: Transform;
  opacity: number;
}

function projectPoint(p: Point, t?: Transform): Point {
  return t ? { x: p.x * t.scale + t.x, y: p.y * t.scale + t.y } : { x: p.x, y: p.y };
}

function projectBox(box: Box, t?: Transform) {
  const scale = t?.scale ?? 1;
  return { ...projectPoint(box, t), width: box.width * scale, height: box.height * scale, coordinateTransform: t };
}

function proxyBox(region: RegionNode, transform?: Transform) {
  const center = region.collapsedPosition ?? { x: region.x + region.width / 2, y: region.y + region.height / 2 };
  return projectBox({ x: center.x - 60, y: center.y - 25, width: 120, height: 50 }, transform);
}

// The target is already in window world coordinates. This maps model geometry
// directly into it, so descendants need only one transform, even at great depth.
function compactTransform(region: RegionNode, target: ReturnType<typeof proxyBox>): Transform {
  const parentScale = target.coordinateTransform?.scale ?? 1;
  const scale = parentScale * Math.min(112 / Math.max(1, region.width), 42 / Math.max(1, region.height));
  return {
    scale,
    x: target.x + (target.width - region.width * scale) / 2 - region.x * scale,
    y: target.y + (target.height - region.height * scale) / 2 - region.y * scale,
  };
}

function displayMode(region: RegionNode, depth: number, options: ProjectionOptions): SubmachineDisplayMode {
  const overrides = options.displayOverrides;
  for (const id of [region.id, region.submachineId]) {
    if (id && overrides && Object.hasOwn(overrides, id)) return overrides[id];
  }
  return options.hierarchyDepth && depth >= options.hierarchyDepth ? 'collapsed' : getRegionDisplayMode(region);
}

function uniqueId(base: string, taken: Set<string>) {
  let id = base;
  while (taken.has(id)) id += ':';
  taken.add(id);
  return id;
}

/** Derive a view without touching the semantic graph, geometry or layout engine. */
export function projectVisibleGraph(doc: StateMachineDocument, options: ProjectionOptions = {}): VisibleGraph {
  const graph: VisibleGraph = { nodes: [], edges: [], regions: [] };
  const rootId = options.focusedSubmachineId ?? null;
  const root = doc.regions.find(r => r.id === rootId);
  if (rootId !== null && !root) throw new Error(`Unknown focused submachine: ${rootId}`);
  const children = new Map<string | null, RegionNode[]>();
  for (const region of doc.regions) {
    const list = children.get(region.parentId) ?? [];
    list.push(region);
    children.set(region.parentId, list);
  }

  // Start traversal *at* the chosen region. Its enclosing windows' barriers,
  // fades and compact transforms must never hide or scale this window.
  const scopes = new Map<string | null, Scope>([[rootId, { path: [], opacity: 1 }]]);
  const modes = new Map<string, SubmachineDisplayMode>();
  for (const [parentId, parent] of scopes) {
    for (const region of children.get(parentId) ?? []) {
      const { id } = region;
      if (scopes.has(id)) throw new Error(`Cyclic hierarchy at ${id}`);
      if (parent.barrier) {
        scopes.set(id, parent);
        continue;
      }
      const path = [...parent.path, id];
      const mode = displayMode(region, path.length, options);
      modes.set(id, mode);
      const common = { id, label: region.label ?? region.submachineId ?? id, displayMode: mode, opacity: parent.opacity };
      let transform = parent.transform;
      if (mode === 'collapsed' || mode === 'compact') {
        const box = proxyBox(region, parent.transform);
        graph.nodes.push({ ...common, ...box, sourceRegionId: id, regionId: parentId,
          kind: mode === 'compact' ? 'compact-region' : 'collapsed-region' });
        if (mode === 'compact') transform = compactTransform(region, box);
      } else {
        const box = projectBox(region, parent.transform);
        graph.regions.push({ ...common, ...box, parentId });
        if (mode === 'hidden') graph.nodes.push({ ...common, ...box, kind: 'boundary-proxy',
          regionId: parentId, sourceRegionId: id, opacity: 0 });
      }
      scopes.set(id, { path, transform, opacity: mode === 'faded' ? 0.24 : parent.opacity,
        barrier: mode === 'collapsed' || mode === 'hidden' ? id : undefined });
    }
  }

  const nodes = new Map(doc.nodes.map(n => [n.id, n]));
  for (const node of doc.nodes) {
    const scope = scopes.get(node.regionId);
    if (!scope || scope.barrier) continue;
    graph.nodes.push({ ...node, ...projectBox(node, scope.transform), kind: 'state', opacity: scope.opacity });
  }

  // Compact regions own their crossing edges. Internal edges use the transform
  // and fade of the deepest scope shared by their two endpoints.
  const endpoint = (node: StateNode, scope: Scope, commonDepth: number) => {
    for (let i = commonDepth; i < scope.path.length; i++) {
      const id = scope.path[i];
      if (modes.get(id) === 'compact') return id;
    }
    return scope.barrier ?? node.id;
  };
  const nodeIds = new Set([...nodes.keys(), ...scopes.keys()].filter((id): id is string => id !== null));
  const edgeIds = new Set(doc.edges.map(e => e.id));
  const sides: Record<'incoming' | 'outgoing', VisibleNode[]> = { incoming: [], outgoing: [] };
  for (const edge of doc.edges) {
    const source = nodes.get(edge.source);
    const target = nodes.get(edge.target);
    if (!source || !target) continue;
    const a = scopes.get(source.regionId);
    const b = scopes.get(target.regionId);
    const original = { originalSource: edge.source, originalTarget: edge.target, label: edge.label };
    if (!a || !b) {
      if (!root || (!a && !b) || options.showExternalConnections === false) continue;
      const direction = a ? 'outgoing' : 'incoming';
      const outside = a ? target : source;
      const inside = a ? source : target;
      const internalId = endpoint(inside, (a ?? b)!, 0);
      const id = uniqueId(`external:${root.id}:${edge.id}`, nodeIds);
      const placeholder: VisibleNode = {
        id, kind: 'external-placeholder', label: `${a ? 'To' : 'From'} ${outside.label ?? outside.id}`,
        x: a ? root.x + root.width + 52 : root.x - 172, y: 0, width: 120, height: 38, regionId: root.parentId,
        external: { originalExternalStateId: outside.id, originalTransitionId: edge.id,
          internalEndpointId: inside.id, direction, containingSubmachineId: root.submachineId ?? root.id },
      };
      sides[direction].push(placeholder);
      graph.nodes.push(placeholder);
      graph.edges.push({ ...original, id: uniqueId(`peripheral:${edge.id}`, edgeIds), isPeripheral: true,
        displaySource: a ? internalId : id, displayTarget: a ? id : internalId, waypoints: [], isRedirected: true });
      continue;
    }
    if (a.barrier && a.barrier === b.barrier) continue;
    let depth = 0;
    while (depth < a.path.length && a.path[depth] === b.path[depth]) depth++;
    const shared = scopes.get(depth ? a.path[depth - 1] : rootId)!;
    const displaySource = endpoint(source, a, depth);
    const displayTarget = endpoint(target, b, depth);
    const isRedirected = displaySource !== edge.source || displayTarget !== edge.target;
    graph.edges.push({
      ...original, id: edge.id, displaySource, displayTarget, isRedirected,
      isUserCreated: edge.isUserCreated, coordinateTransform: shared.transform, opacity: shared.opacity,
      labelPosition: !isRedirected && edge.labelPosition ? projectPoint(edge.labelPosition, shared.transform) : undefined,
      waypoints: isRedirected ? [] : edge.waypoints.map(p => projectPoint(p, shared.transform)),
    });
  }
  if (root) for (const side of Object.values(sides)) {
    side.forEach((node, i) => {
      node.y = root.y + (root.height - node.height) / 2 + (i - (side.length - 1) / 2) * 60;
    });
  }
  return graph;
}
