import type {
  Point,
  ProjectionOptions,
  RegionNode,
  StateMachineDocument,
  SubmachineDisplayMode,
  VisibleEdge,
  VisibleGraph,
  VisibleNode,
  VisibleRegion,
} from '../types/graph';
import { getRegionDisplayMode } from './graphModel';

const DEFAULT_SUBMACHINE_WIDTH = 120;
const DEFAULT_SUBMACHINE_HEIGHT = 50;

function modeFor(region: RegionNode, depth: number, options: ProjectionOptions): SubmachineDisplayMode {
  const override = options.displayOverrides?.[region.id]
    ?? options.displayOverrides?.[region.submachineId ?? region.id];
  if (override) return override;
  if (options.hierarchyDepth && depth >= options.hierarchyDepth) return 'collapsed';
  return getRegionDisplayMode(region);
}

function parentChain(start: string | null, regions: Map<string, RegionNode>): RegionNode[] {
  const result: RegionNode[] = [];
  const seen = new Set<string>();
  let current = start;
  while (current && !seen.has(current)) {
    seen.add(current);
    const region = regions.get(current);
    if (!region) break;
    result.push(region);
    current = region.parentId;
  }
  return result;
}

function isInside(start: string | null, root: string, regions: Map<string, RegionNode>): boolean {
  return parentChain(start, regions).some((region) => region.id === root);
}

function regionDepth(region: RegionNode, regions: Map<string, RegionNode>): number {
  return parentChain(region.parentId, regions).length + 1;
}

function fadeOpacity(regionId: string | null, regions: Map<string, RegionNode>, modes: Map<string, SubmachineDisplayMode>, focus?: string): number {
  return parentChain(regionId, regions).some((region) => region.id !== focus && modes.get(region.id) === 'faded') ? 0.24 : 1;
}

function hiddenAncestor(regionId: string | null, regions: Map<string, RegionNode>, modes: Map<string, SubmachineDisplayMode>, focus?: string): RegionNode | null {
  const barriers = parentChain(regionId, regions).filter((region) => region.id !== focus && ['collapsed', 'hidden'].includes(modes.get(region.id) ?? 'expanded'));
  return barriers.at(-1) ?? null;
}

function endpointProxy(
  regionId: string | null,
  otherRegionId: string | null,
  nodeId: string,
  regions: Map<string, RegionNode>,
  modes: Map<string, SubmachineDisplayMode>,
  focus?: string,
): string {
  const chain = parentChain(regionId, regions).filter((region) => region.id !== focus);
  // The outermost visible barrier wins (including compact ancestors of hidden children).
  const barrier = chain.filter((region) => {
    const mode = modes.get(region.id);
    return mode === 'collapsed' || mode === 'hidden' || (mode === 'compact' && !isInside(otherRegionId, region.id, regions));
  }).at(-1);
  return barrier?.id ?? nodeId;
}

function proxyNode(region: RegionNode, mode: 'collapsed' | 'compact'): VisibleNode {
  const center = region.collapsedPosition ?? { x: region.x + region.width / 2, y: region.y + region.height / 2 };
  return {
    id: region.id,
    label: region.label ?? region.submachineId ?? region.id,
    kind: mode === 'compact' ? 'compact-region' : 'collapsed-region',
    displayMode: mode,
    x: center.x - DEFAULT_SUBMACHINE_WIDTH / 2,
    y: center.y - DEFAULT_SUBMACHINE_HEIGHT / 2,
    width: DEFAULT_SUBMACHINE_WIDTH,
    height: DEFAULT_SUBMACHINE_HEIGHT,
    regionId: region.parentId,
    sourceRegionId: region.id,
  };
}

function compactTransform(source: VisibleRegion, target: VisibleNode) {
  const pad = 4 * (target.coordinateTransform?.scale ?? 1);
  const scale = Math.max(Number.EPSILON, Math.min(
    Math.max(Number.EPSILON, target.width - pad * 2) / Math.max(Number.EPSILON, source.width),
    Math.max(Number.EPSILON, target.height - pad * 2) / Math.max(Number.EPSILON, source.height),
  ));
  return {
    scale,
    x: target.x + (target.width - source.width * scale) / 2 - source.x * scale,
    y: target.y + (target.height - source.height * scale) / 2 - source.y * scale,
  };
}

function projectCompactContents(
  doc: StateMachineDocument,
  graph: VisibleGraph,
  modes: Map<string, SubmachineDisplayMode>,
  regions: Map<string, RegionNode>,
  focus?: string,
): void {
  const compactRegions = doc.regions
    .filter((region) => modes.get(region.id) === 'compact' && region.id !== focus)
    .sort((a, b) => regionDepth(a, regions) - regionDepth(b, regions));
  const sourceEdges = new Map(doc.edges.map((edge) => [edge.id, edge]));
  const sourceNodes = new Map(doc.nodes.map((node) => [node.id, node]));

  for (const region of compactRegions) {
    const visibleRegion = graph.regions.find((item) => item.id === region.id);
    const target = graph.nodes.find((item) => item.id === region.id && item.kind === 'compact-region');
    if (!visibleRegion || !target) continue;
    const matrix = compactTransform(visibleRegion, target);
    const transformPoint = (point: Point): Point => ({ x: point.x * matrix.scale + matrix.x, y: point.y * matrix.scale + matrix.y });

    for (const node of graph.nodes) {
      if (node.id !== region.id && isInside(node.regionId, region.id, regions)) {
        const topLeft = transformPoint(node);
        node.x = topLeft.x;
        node.y = topLeft.y;
        node.width *= matrix.scale;
        node.height *= matrix.scale;
        const previous = node.coordinateTransform ?? { scale: 1, x: 0, y: 0 };
        node.coordinateTransform = {
          scale: matrix.scale * previous.scale,
          x: matrix.scale * previous.x + matrix.x,
          y: matrix.scale * previous.y + matrix.y,
        };
      }
    }
    for (const child of graph.regions) {
      if (child.id !== region.id && isInside(child.parentId, region.id, regions)) {
        const topLeft = transformPoint(child);
        child.x = topLeft.x;
        child.y = topLeft.y;
        child.width *= matrix.scale;
        child.height *= matrix.scale;
        const previous = child.coordinateTransform ?? { scale: 1, x: 0, y: 0 };
        child.coordinateTransform = {
          scale: matrix.scale * previous.scale,
          x: matrix.scale * previous.x + matrix.x,
          y: matrix.scale * previous.y + matrix.y,
        };
      }
    }
    for (const edge of graph.edges) {
      const source = sourceEdges.get(edge.id);
      const sourceNode = source && sourceNodes.get(source.source);
      const targetNode = source && sourceNodes.get(source.target);
      if (!sourceNode || !targetNode || !isInside(sourceNode.regionId, region.id, regions) || !isInside(targetNode.regionId, region.id, regions)) continue;
      edge.waypoints = edge.waypoints.map(transformPoint);
      if (edge.labelPosition) edge.labelPosition = transformPoint(edge.labelPosition);
      const previous = edge.coordinateTransform ?? { scale: 1, x: 0, y: 0 };
      edge.coordinateTransform = {
        scale: matrix.scale * previous.scale,
        x: matrix.scale * previous.x + matrix.x,
        y: matrix.scale * previous.y + matrix.y,
      };
    }
  }
  graph.regions = graph.regions.filter((region) => region.displayMode !== 'compact');
}

function peripheralConnections(
  doc: StateMachineDocument,
  focusId: string,
  includeExternal: boolean,
  regions: Map<string, RegionNode>,
  modes: Map<string, SubmachineDisplayMode>,
  graph: VisibleGraph,
): void {
  if (!includeExternal) return;
  const root = regions.get(focusId);
  if (!root) return;
  const nodeById = new Map(doc.nodes.map((node) => [node.id, node]));
  const externalNodes = new Map<string, VisibleNode>();
  const candidates = doc.edges.flatMap((edge) => {
    const source = nodeById.get(edge.source);
    const target = nodeById.get(edge.target);
    if (!source || !target) return [];
    const sourceInside = isInside(source.regionId, focusId, regions);
    const targetInside = isInside(target.regionId, focusId, regions);
    return sourceInside === targetInside ? [] : [{ edge, source, target, direction: targetInside ? 'incoming' as const : 'outgoing' as const }];
  });

  candidates.forEach(({ edge, source, target, direction }, index) => {
    const external = direction === 'incoming' ? source : target;
    const internal = direction === 'incoming' ? target : source;
    const id = `external:${focusId}:${edge.id}`;
    const placeholder: VisibleNode = {
      id,
      label: `${direction === 'incoming' ? 'From' : 'To'} ${external.label ?? external.id}`,
      kind: 'external-placeholder',
      x: direction === 'incoming' ? root.x - 150 : root.x + root.width + 30,
      y: root.y + 28 + index * 52,
      width: 120,
      height: 38,
      regionId: root.parentId,
      external: {
        originalExternalStateId: external.id,
        originalTransitionId: edge.id,
        internalEndpointId: internal.id,
        direction,
        containingSubmachineId: root.submachineId ?? root.id,
      },
    };
    externalNodes.set(id, placeholder);
    const sourceProxy = direction === 'incoming'
      ? endpointProxy(source.regionId, target.regionId, source.id, regions, modes, focusId)
      : endpointProxy(source.regionId, target.regionId, source.id, regions, modes, focusId);
    const targetProxy = direction === 'incoming'
      ? endpointProxy(target.regionId, source.regionId, target.id, regions, modes, focusId)
      : endpointProxy(target.regionId, source.regionId, target.id, regions, modes, focusId);
    const displayedSource = direction === 'incoming' ? id : sourceProxy;
    const displayedTarget = direction === 'incoming' ? targetProxy : id;
    graph.edges.push({
      id: `peripheral:${edge.id}`,
      originalSource: edge.source,
      originalTarget: edge.target,
      displaySource: displayedSource,
      displayTarget: displayedTarget,
      label: edge.label,
      waypoints: [],
      isRedirected: true,
      isPeripheral: true,
    });
  });
  graph.nodes.push(...externalNodes.values());
}

/** Pure presentation projection. It never edits the document's graph or endpoints. */
export function projectVisibleGraph(doc: StateMachineDocument, options: ProjectionOptions = {}): VisibleGraph {
  const regionMap = new Map<string, RegionNode>(doc.regions.map((region) => [region.id, region]));
  const nodeMap = new Map(doc.nodes.map((node) => [node.id, node]));
  const focus = options.focusedSubmachineId;
  if (focus && !regionMap.has(focus)) throw new Error(`Unknown focused submachine: ${focus}`);
  const focusDepth = focus ? regionDepth(regionMap.get(focus)!, regionMap) : 0;
  const modes = new Map<string, SubmachineDisplayMode>();
  for (const region of doc.regions) {
    const relativeDepth = regionDepth(region, regionMap) - focusDepth;
    const adjusted = focus && !isInside(region.parentId, focus, regionMap) && region.id !== focus ? 'collapsed' : undefined;
    modes.set(region.id, adjusted ?? modeFor(region, Math.max(1, relativeDepth), options));
  }
  if (focus) modes.set(focus, 'expanded');

  const visibleRegions: VisibleRegion[] = [];
  const visibleNodes: VisibleNode[] = [];
  const inFocus = (regionId: string | null) => !focus || isInside(regionId, focus, regionMap);

  for (const region of doc.regions) {
    if (focus && (region.id === focus || !isInside(region.parentId, focus, regionMap))) continue;
    if (hiddenAncestor(region.parentId, regionMap, modes, focus)) continue;
    const mode = modes.get(region.id) ?? 'expanded';
    // Fade the enclosed diagram, while keeping its own solid boundary legible.
    const opacity = fadeOpacity(region.parentId, regionMap, modes, focus);
    if (mode === 'collapsed' || mode === 'compact') visibleNodes.push({ ...proxyNode(region, mode), opacity });
    if (mode !== 'collapsed') visibleRegions.push({
      id: region.id,
      label: region.label ?? region.submachineId ?? region.id,
      parentId: region.parentId,
      x: region.x,
      y: region.y,
      width: region.width,
      height: region.height,
      displayMode: mode,
      opacity,
    });
    if (mode === 'hidden') visibleNodes.push({
      id: region.id,
      label: region.label ?? region.id,
      kind: 'boundary-proxy',
      displayMode: 'hidden',
      x: region.x,
      y: region.y,
      width: region.width,
      height: region.height,
      regionId: region.parentId,
      sourceRegionId: region.id,
      opacity: 0,
    });
  }

  for (const node of doc.nodes) {
    if (!inFocus(node.regionId) || hiddenAncestor(node.regionId, regionMap, modes, focus)) continue;
    visibleNodes.push({
      id: node.id,
      label: node.label,
      kind: 'state',
      x: node.x,
      y: node.y,
      width: node.width,
      height: node.height,
      regionId: node.regionId,
      isUserCreated: node.isUserCreated,
      opacity: fadeOpacity(node.regionId, regionMap, modes, focus),
    });
  }

  const visibleEdges: VisibleEdge[] = [];
  for (const edge of doc.edges) {
    const source = nodeMap.get(edge.source);
    const target = nodeMap.get(edge.target);
    if (!source || !target) continue;
    const sourceInsideFocus = inFocus(source.regionId);
    const targetInsideFocus = inFocus(target.regionId);
    if (!sourceInsideFocus || !targetInsideFocus) continue;
    const sourceHidden = hiddenAncestor(source.regionId, regionMap, modes, focus);
    const targetHidden = hiddenAncestor(target.regionId, regionMap, modes, focus);
    if (sourceHidden && targetHidden && sourceHidden.id === targetHidden.id) continue;
    const displaySource = endpointProxy(source.regionId, target.regionId, edge.source, regionMap, modes, focus);
    const displayTarget = endpointProxy(target.regionId, source.regionId, edge.target, regionMap, modes, focus);
    visibleEdges.push({
      id: edge.id,
      originalSource: edge.source,
      originalTarget: edge.target,
      displaySource,
      displayTarget,
      label: edge.label,
      labelPosition: displaySource === edge.source && displayTarget === edge.target && edge.labelPosition ? { ...edge.labelPosition } : undefined,
      waypoints: displaySource === edge.source && displayTarget === edge.target
        ? edge.waypoints.map((point) => ({ ...point }))
        : [],
      isRedirected: displaySource !== edge.source || displayTarget !== edge.target,
      isUserCreated: edge.isUserCreated,
      opacity: Math.min(fadeOpacity(source.regionId, regionMap, modes, focus), fadeOpacity(target.regionId, regionMap, modes, focus)),
    });
  }

  const graph: VisibleGraph = { nodes: visibleNodes, edges: visibleEdges, regions: visibleRegions };
  if (focus) peripheralConnections(doc, focus, options.showExternalConnections ?? true, regionMap, modes, graph);
  projectCompactContents(doc, graph, modes, regionMap, focus);
  return graph;
}
