import {
  DEFAULT_STATE_HEIGHT,
  DEFAULT_STATE_WIDTH,
  type AffineTransform,
  type Point,
  type ProjectionContext,
  type RegionDisplayMode,
  type RegionNode,
  type StateMachineDocument,
  type VisibleEdge,
  type VisibleGraph,
  type VisibleNode,
  type VisibleRegion,
} from '../types/graph';
import { resolveRegionDisplayMode } from './graphModel';

const COMPACT_INNER_PADDING = 6;
const EXTERNAL_PLACEHOLDER_WIDTH = 132;
const EXTERNAL_PLACEHOLDER_HEIGHT = 40;
const EXTERNAL_PLACEHOLDER_GAP_X = 42;
const EXTERNAL_PLACEHOLDER_STEP_Y = 56;

function collectAncestorChain(
  startRegionId: string | null,
  regionMap: Map<string, RegionNode>,
): RegionNode[] {
  const chain: RegionNode[] = [];
  const seen = new Set<string>();
  let cur = startRegionId;
  while (cur && !seen.has(cur)) {
    seen.add(cur);
    const region = regionMap.get(cur);
    if (!region) break;
    chain.push(region);
    cur = region.parentId;
  }
  return chain;
}

function isDescendantOf(
  regionId: string | null,
  ancestorId: string,
  regionMap: Map<string, RegionNode>,
): boolean {
  return collectAncestorChain(regionId, regionMap).some((r) => r.id === ancestorId);
}

function computeDepth(region: RegionNode, regionMap: Map<string, RegionNode>): number {
  return collectAncestorChain(region.parentId, regionMap).length + 1;
}

function composeAffine(outer: AffineTransform, inner: AffineTransform): AffineTransform {
  return {
    scale: outer.scale * inner.scale,
    tx: outer.scale * inner.tx + outer.tx,
    ty: outer.scale * inner.ty + outer.ty,
  };
}

function applyAffinePoint(t: AffineTransform, p: Point): Point {
  return {
    x: p.x * t.scale + t.tx,
    y: p.y * t.scale + t.ty,
  };
}

function computeCompactFitTransform(
  sourceBox: { x: number; y: number; width: number; height: number },
  targetBox: { x: number; y: number; width: number; height: number },
  parentScale: number,
): AffineTransform {
  const pad = COMPACT_INNER_PADDING * parentScale;
  const availW = Math.max(Number.EPSILON, targetBox.width - pad * 2);
  const availH = Math.max(Number.EPSILON, targetBox.height - pad * 2);
  const srcW = Math.max(Number.EPSILON, sourceBox.width);
  const srcH = Math.max(Number.EPSILON, sourceBox.height);
  const scale = Math.max(Number.EPSILON, Math.min(availW / srcW, availH / srcH));
  return {
    scale,
    tx: targetBox.x + (targetBox.width - srcW * scale) / 2 - sourceBox.x * scale,
    ty: targetBox.y + (targetBox.height - srcH * scale) / 2 - sourceBox.y * scale,
  };
}

/**
 * Pure presentation projection from UnderlyingGraph + ProjectionContext to VisibleGraph.
 *
 * Guarantees:
 * - Never mutates the input document.
 * - Preserves original transition endpoints (originalSource/originalTarget) in all modes.
 * - Supports expanded, collapsed, faded, hidden, recursive compact, hierarchy depth 1/2/3,
 *   and focused submachine windows with optional external connection placeholders.
 */
export function projectVisibleGraph(
  doc: StateMachineDocument,
  context: ProjectionContext = {},
): VisibleGraph {
  const regionMap = new Map<string, RegionNode>(doc.regions.map((r) => [r.id, r]));
  const nodeMap = new Map(doc.nodes.map((n) => [n.id, n]));

  const focusId = context.focusRegionId ?? null;
  if (focusId !== null && !regionMap.has(focusId)) {
    throw new Error(`Unknown focus region: ${focusId}`);
  }
  const focusDepth = focusId ? computeDepth(regionMap.get(focusId)!, regionMap) : 0;

  // 1. Resolve effective display mode per region for this view context.
  const effectiveModes = new Map<string, RegionDisplayMode>();
  for (const region of doc.regions) {
    if (focusId && region.id === focusId) {
      effectiveModes.set(region.id, 'expanded');
      continue;
    }
    if (focusId && !isDescendantOf(region.parentId, focusId, regionMap)) {
      effectiveModes.set(region.id, 'collapsed');
      continue;
    }

    const override =
      context.modeOverrides?.[region.id] ??
      (region.submachineId ? context.modeOverrides?.[region.submachineId] : undefined);
    if (override) {
      effectiveModes.set(region.id, override);
      continue;
    }

    const relDepth = Math.max(1, computeDepth(region, regionMap) - focusDepth);
    if (context.hierarchyDepth !== undefined && relDepth >= context.hierarchyDepth) {
      effectiveModes.set(region.id, 'collapsed');
      continue;
    }

    effectiveModes.set(region.id, resolveRegionDisplayMode(region));
  }

  const inFocusScope = (regionId: string | null): boolean =>
    focusId === null || isDescendantOf(regionId, focusId, regionMap);

  const findOpaqueAncestor = (regionId: string | null): RegionNode | null => {
    const chain = collectAncestorChain(regionId, regionMap).filter((r) => r.id !== focusId);
    let outermost: RegionNode | null = null;
    for (const r of chain) {
      const m = effectiveModes.get(r.id) ?? 'expanded';
      if (m === 'collapsed' || m === 'hidden') {
        outermost = r;
      }
    }
    return outermost;
  };

  const hasFadedAncestor = (regionId: string | null): boolean =>
    collectAncestorChain(regionId, regionMap).some(
      (r) => r.id !== focusId && effectiveModes.get(r.id) === 'faded',
    );

  const resolveEndpointProxy = (
    endpointRegionId: string | null,
    peerRegionId: string | null,
    nodeId: string,
  ): string => {
    const chain = collectAncestorChain(endpointRegionId, regionMap).filter((r) => r.id !== focusId);
    let outermostBarrier: RegionNode | null = null;
    for (const r of chain) {
      const m = effectiveModes.get(r.id) ?? 'expanded';
      const blocks =
        m === 'collapsed' ||
        m === 'hidden' ||
        (m === 'compact' && !isDescendantOf(peerRegionId, r.id, regionMap));
      if (blocks) {
        outermostBarrier = r;
      }
    }
    return outermostBarrier ? outermostBarrier.id : nodeId;
  };

  const makeProxyNode = (
    region: RegionNode,
    mode: 'collapsed' | 'compact',
    faded: boolean,
  ): VisibleNode => {
    const center = region.collapsedPosition ?? {
      x: region.x + region.width / 2,
      y: region.y + region.height / 2,
    };
    return {
      id: region.id,
      label: region.label ?? region.submachineId ?? region.id,
      kind: mode === 'compact' ? 'compact-region' : 'collapsed-region',
      displayMode: mode,
      x: center.x - DEFAULT_STATE_WIDTH / 2,
      y: center.y - DEFAULT_STATE_HEIGHT / 2,
      width: DEFAULT_STATE_WIDTH,
      height: DEFAULT_STATE_HEIGHT,
      regionId: region.parentId,
      sourceRegionId: region.id,
      faded,
    };
  };

  const visibleRegions: VisibleRegion[] = [];
  const visibleNodes: VisibleNode[] = [];

  // 2. Project regions
  for (const region of doc.regions) {
    if (focusId && (region.id === focusId || !isDescendantOf(region.parentId, focusId, regionMap))) {
      continue;
    }
    if (findOpaqueAncestor(region.parentId)) {
      continue;
    }

    const mode = effectiveModes.get(region.id) ?? 'expanded';
    const faded = hasFadedAncestor(region.parentId);

    if (mode === 'collapsed' || mode === 'compact') {
      visibleNodes.push(makeProxyNode(region, mode, faded));
    }

    if (mode !== 'collapsed') {
      visibleRegions.push({
        id: region.id,
        label: region.label ?? region.submachineId ?? region.id,
        parentId: region.parentId,
        x: region.x,
        y: region.y,
        width: region.width,
        height: region.height,
        displayMode: mode,
        faded,
      });
    }

    if (mode === 'hidden') {
      visibleNodes.push({
        id: region.id,
        label: region.label ?? region.id,
        kind: 'hidden-boundary',
        displayMode: 'hidden',
        x: region.x,
        y: region.y,
        width: region.width,
        height: region.height,
        regionId: region.parentId,
        sourceRegionId: region.id,
        faded,
      });
    }
  }

  // 3. Project state nodes
  for (const node of doc.nodes) {
    if (!inFocusScope(node.regionId) || findOpaqueAncestor(node.regionId)) {
      continue;
    }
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
      faded: hasFadedAncestor(node.regionId),
    });
  }

  // 4. Project internal & cross-boundary edges within the active focus scope
  const visibleEdges: VisibleEdge[] = [];
  for (const edge of doc.edges) {
    const src = nodeMap.get(edge.source);
    const tgt = nodeMap.get(edge.target);
    if (!src || !tgt) continue;

    if (!inFocusScope(src.regionId) || !inFocusScope(tgt.regionId)) {
      continue;
    }

    const srcOpaque = findOpaqueAncestor(src.regionId);
    const tgtOpaque = findOpaqueAncestor(tgt.regionId);
    if (srcOpaque && tgtOpaque && srcOpaque.id === tgtOpaque.id) {
      continue;
    }

    const displaySource = resolveEndpointProxy(src.regionId, tgt.regionId, edge.source);
    const displayTarget = resolveEndpointProxy(tgt.regionId, src.regionId, edge.target);
    const isRedirected = displaySource !== edge.source || displayTarget !== edge.target;

    visibleEdges.push({
      id: edge.id,
      originalSource: edge.source,
      originalTarget: edge.target,
      displaySource,
      displayTarget,
      label: edge.label,
      labelPos: !isRedirected && edge.labelOffset ? { ...edge.labelOffset } : undefined,
      waypoints: isRedirected ? [] : edge.waypoints.map((p) => ({ x: p.x, y: p.y })),
      isRedirected,
      isUserCreated: edge.isUserCreated,
      faded: hasFadedAncestor(src.regionId) || hasFadedAncestor(tgt.regionId),
    });
  }

  // 5. Add peripheral external connection placeholders in focused submachine windows
  if (focusId && (context.showExternalConnections ?? true)) {
    const focusRegion = regionMap.get(focusId)!;
    let incomingIdx = 0;
    let outgoingIdx = 0;

    for (const edge of doc.edges) {
      const src = nodeMap.get(edge.source);
      const tgt = nodeMap.get(edge.target);
      if (!src || !tgt) continue;

      const srcIn = isDescendantOf(src.regionId, focusId, regionMap);
      const tgtIn = isDescendantOf(tgt.regionId, focusId, regionMap);
      if (srcIn === tgtIn) continue;

      const direction: 'incoming' | 'outgoing' = tgtIn ? 'incoming' : 'outgoing';
      const externalNode = direction === 'incoming' ? src : tgt;
      const internalNode = direction === 'incoming' ? tgt : src;
      const slot = direction === 'incoming' ? incomingIdx++ : outgoingIdx++;
      const placeholderId = `ext:${focusId}:${edge.id}`;

      visibleNodes.push({
        id: placeholderId,
        label: `${direction === 'incoming' ? 'From' : 'To'} ${externalNode.label ?? externalNode.id}`,
        kind: 'external-ref',
        x:
          direction === 'incoming'
            ? focusRegion.x - EXTERNAL_PLACEHOLDER_WIDTH - EXTERNAL_PLACEHOLDER_GAP_X
            : focusRegion.x + focusRegion.width + EXTERNAL_PLACEHOLDER_GAP_X,
        y: focusRegion.y + 24 + slot * EXTERNAL_PLACEHOLDER_STEP_Y,
        width: EXTERNAL_PLACEHOLDER_WIDTH,
        height: EXTERNAL_PLACEHOLDER_HEIGHT,
        regionId: focusRegion.parentId,
        externalMeta: {
          externalStateId: externalNode.id,
          transitionId: edge.id,
          internalStateId: internalNode.id,
          direction,
          submachineId: focusRegion.submachineId ?? focusRegion.id,
        },
      });

      const internalDisplayId = resolveEndpointProxy(
        internalNode.regionId,
        externalNode.regionId,
        internalNode.id,
      );

      visibleEdges.push({
        id: `ext-edge:${edge.id}`,
        originalSource: edge.source,
        originalTarget: edge.target,
        displaySource: direction === 'incoming' ? placeholderId : internalDisplayId,
        displayTarget: direction === 'incoming' ? internalDisplayId : placeholderId,
        label: edge.label,
        waypoints: [],
        isRedirected: true,
        isExternalPlaceholder: true,
      });
    }
  }

  // 6. Recursively apply compact affine transforms shallowest-first
  const compactRegions = doc.regions
    .filter((r) => r.id !== focusId && effectiveModes.get(r.id) === 'compact')
    .sort((a, b) => computeDepth(a, regionMap) - computeDepth(b, regionMap));

  const edgeById = new Map(doc.edges.map((e) => [e.id, e]));

  for (const compactReg of compactRegions) {
    const sourceRegionBox = visibleRegions.find((vr) => vr.id === compactReg.id);
    const targetProxy = visibleNodes.find(
      (vn) => vn.id === compactReg.id && vn.kind === 'compact-region',
    );
    if (!sourceRegionBox || !targetProxy) continue;

    const parentScale = targetProxy.originTransform?.scale ?? 1;
    const fit = computeCompactFitTransform(sourceRegionBox, targetProxy, parentScale);

    for (const vn of visibleNodes) {
      if (vn.id === compactReg.id) continue;
      if (!isDescendantOf(vn.regionId, compactReg.id, regionMap)) continue;
      const pt = applyAffinePoint(fit, vn);
      vn.x = pt.x;
      vn.y = pt.y;
      vn.width *= fit.scale;
      vn.height *= fit.scale;
      vn.originTransform = composeAffine(fit, vn.originTransform ?? { scale: 1, tx: 0, ty: 0 });
    }

    for (const vr of visibleRegions) {
      if (vr.id === compactReg.id) continue;
      if (!isDescendantOf(vr.parentId, compactReg.id, regionMap)) continue;
      const pt = applyAffinePoint(fit, vr);
      vr.x = pt.x;
      vr.y = pt.y;
      vr.width *= fit.scale;
      vr.height *= fit.scale;
      vr.originTransform = composeAffine(fit, vr.originTransform ?? { scale: 1, tx: 0, ty: 0 });
    }

    for (const ve of visibleEdges) {
      const orig = edgeById.get(ve.id);
      if (!orig) continue;
      const src = nodeMap.get(orig.source);
      const tgt = nodeMap.get(orig.target);
      if (
        !src ||
        !tgt ||
        !isDescendantOf(src.regionId, compactReg.id, regionMap) ||
        !isDescendantOf(tgt.regionId, compactReg.id, regionMap)
      ) {
        continue;
      }
      ve.waypoints = ve.waypoints.map((wp) => applyAffinePoint(fit, wp));
      if (ve.labelPos) {
        ve.labelPos = applyAffinePoint(fit, ve.labelPos);
      }
      ve.originTransform = composeAffine(fit, ve.originTransform ?? { scale: 1, tx: 0, ty: 0 });
    }
  }

  return {
    nodes: visibleNodes,
    edges: visibleEdges,
    regions: visibleRegions.filter((r) => r.displayMode !== 'compact'),
  };
}
