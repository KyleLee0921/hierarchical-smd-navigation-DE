/** SVG renderer for VisibleGraph. Stateless: all interaction flows through `handlers`. */
import type { MouseEvent, PointerEvent, Ref } from 'react';
import type { Point, VisibleEdge, VisibleGraph, VisibleNode, VisibleRegion } from '../types/graph';
import { boxCenter, drawEdges, polylineMidpoint, polylinePath, type Viewport } from './geometry';
import type { Mode, Selection } from './useDiagramInteraction';

export interface CanvasHandlers {
  onBackgroundPointerDown(event: PointerEvent): void;
  onBackgroundContextMenu(event: MouseEvent): void;
  onNodePointerDown(event: PointerEvent, node: VisibleNode): void;
  onNodeContextMenu(event: MouseEvent, node: VisibleNode): void;
  onEdgePointerDown(event: PointerEvent, edge: VisibleEdge): void;
  onEdgeDoubleClick(event: MouseEvent, edge: VisibleEdge): void;
  onEdgeLabelPointerDown(event: PointerEvent, edge: VisibleEdge, position: Point): void;
  onWaypointPointerDown(event: PointerEvent, edge: VisibleEdge, waypoints: Point[], index: number): void;
  onWaypointContextMenu(event: MouseEvent, edge: VisibleEdge, index: number): void;
}

export interface DiagramCanvasProps {
  graph: VisibleGraph;
  viewport: Viewport;
  selection: Selection | null;
  mode: Mode;
  pendingSource: string | null;
  handlers: CanvasHandlers;
  svgRef?: Ref<SVGSVGElement>;
}

const FADED_OPACITY = 0.25;
/** Suppress sub-pixel text below this screen px height; it returns automatically on zoom in. */
const MIN_LEGIBLE_SCREEN_FONT_PX = 0.8;

const cx = (...names: (string | false | undefined)[]) => names.filter(Boolean).join(' ');

function arrowKey(selected: boolean, scale: number): string {
  return `${selected ? 'sel' : 'std'}-${scale === 1 ? '1' : scale.toPrecision(6)}`;
}

/** Paint outer regions before inner nested regions. */
function sortRegionsOutermostFirst(regions: VisibleRegion[]): VisibleRegion[] {
  const byId = new Map(regions.map((r) => [r.id, r]));
  const depthOf = (r: VisibleRegion) => {
    let d = 0;
    for (let id = r.parentId; id && d < regions.length; id = byId.get(id)?.parentId ?? null) d++;
    return d;
  };
  return [...regions].sort((a, b) => depthOf(a) - depthOf(b));
}

function ArrowMarker({ id, size, selected }: { id: string; size: number; selected: boolean }) {
  return (
    <marker
      id={id}
      viewBox="0 0 10 10"
      refX="10"
      refY="5"
      markerWidth={size}
      markerHeight={size}
      markerUnits="userSpaceOnUse"
      orient="auto"
    >
      <path d="M0 0 L10 5 L0 10 Z" fill={selected ? '#2563eb' : '#6b7280'} />
    </marker>
  );
}

export function DiagramCanvas({
  graph,
  viewport,
  selection,
  mode,
  pendingSource,
  handlers,
  svgRef,
}: DiagramCanvasProps) {
  const drawnEdges = drawEdges(graph);
  const selectedEdge =
    selection?.type === 'edge'
      ? drawnEdges.find((item) => item.edge.id === selection.id)
      : undefined;
  const showHandles = mode === 'select' && selectedEdge && !selectedEdge.edge.isRedirected;

  // Collect scale-specific arrowhead markers so compact nested edges scale proportionally.
  const markers = new Map<string, { id: string; size: number; selected: boolean }>();
  for (const { edge } of drawnEdges) {
    const selected = edge.id === selectedEdge?.edge.id;
    const scale = edge.originTransform?.scale ?? 1;
    const key = arrowKey(selected, scale);
    if (!markers.has(key)) {
      markers.set(key, { id: `arrow-${key}`, size: 10 * scale, selected });
    }
  }

  // Sort compact enclosures shallowest-first so nested compact boxes paint cleanly in order.
  const parentLookup = new Map<string, string | null>([
    ...graph.regions.map((r): [string, string | null] => [r.id, r.parentId]),
    ...graph.nodes
      .filter((n) => n.kind === 'compact-region')
      .map((n): [string, string | null] => [n.id, n.regionId]),
  ]);
  const nestingDepth = (node: VisibleNode) => {
    let d = 0;
    for (let id = node.regionId; id && d < parentLookup.size; id = parentLookup.get(id) ?? null) d++;
    return d;
  };

  const compactContainers = graph.nodes
    .filter((n) => n.kind === 'compact-region')
    .sort((a, b) => nestingDepth(a) - nestingDepth(b));

  const foregroundNodes = graph.nodes.filter((n) => n.kind !== 'compact-region');

  const renderNode = (node: VisibleNode) => {
    if (node.kind === 'hidden-boundary') return null;

    const center = boxCenter(node);
    const label = node.label ?? node.id;
    const scale = node.originTransform?.scale ?? 1;
    const fontSize = 13 * scale;
    const showText = fontSize * viewport.scale >= MIN_LEGIBLE_SCREEN_FONT_PX;
    const isSelected = selection?.type === 'node' && selection.id === node.id;
    const isPending = pendingSource === node.id;

    const tooltip = node.externalMeta
      ? `${label} (${node.externalMeta.externalStateId}) · ${node.externalMeta.direction} · ${node.externalMeta.transitionId} ↔ ${node.externalMeta.internalStateId}`
      : `${label} (${Math.round(node.x)}, ${Math.round(node.y)})`;

    return (
      <g
        key={node.id}
        className={cx(
          'node',
          node.kind === 'state' ? 'state' : node.kind,
          node.isUserCreated && 'user-created',
          isSelected && 'selected',
          isPending && 'pending',
        )}
        style={{ opacity: node.faded ? FADED_OPACITY : 1 }}
        data-node-id={node.id}
        data-node-kind={node.kind}
        data-external-state-id={node.externalMeta?.externalStateId}
        data-external-transition-id={node.externalMeta?.transitionId}
        data-internal-state-id={node.externalMeta?.internalStateId}
        data-external-direction={node.externalMeta?.direction}
        data-containing-submachine={node.externalMeta?.submachineId}
        onPointerDown={(event) => handlers.onNodePointerDown(event, node)}
        onContextMenu={(event) => handlers.onNodeContextMenu(event, node)}
      >
        <title>{tooltip}</title>
        {node.kind === 'collapsed-region' || node.kind === 'compact-region' ? (
          <>
            <rect
              className="submachine-box"
              x={node.x}
              y={node.y}
              width={node.width}
              height={node.height}
              rx={8 * scale}
              strokeWidth={3 * scale}
            />
            {node.kind === 'collapsed-region' && showText && (
              <text
                className="expand-badge"
                x={node.x + 12 * scale}
                y={node.y + 12 * scale}
                fontSize={14 * scale}
              >
                ⊕
              </text>
            )}
            {showText && (
              <text
                x={center.x}
                y={node.kind === 'compact-region' ? node.y - 7 * scale : center.y + 3 * scale}
                fontSize={fontSize}
              >
                {label}
              </text>
            )}
          </>
        ) : (
          <>
            <rect
              className={node.kind === 'external-ref' ? 'external-ref-box' : undefined}
              x={node.x}
              y={node.y}
              width={node.width}
              height={node.height}
              rx={8 * scale}
              strokeWidth={(isSelected || isPending ? 3 : 1.5) * scale}
            />
            {showText && (
              <text x={center.x} y={center.y} fontSize={fontSize}>
                {label}
              </text>
            )}
          </>
        )}
      </g>
    );
  };

  return (
    <svg
      ref={svgRef}
      className={`diagram-canvas mode-${mode}`}
      tabIndex={0}
      onPointerDown={handlers.onBackgroundPointerDown}
      onContextMenu={handlers.onBackgroundContextMenu}
    >
      <defs>
        {[...markers.values()].map((m) => (
          <ArrowMarker key={m.id} {...m} />
        ))}
      </defs>
      <g transform={`translate(${viewport.x} ${viewport.y}) scale(${viewport.scale})`}>
        {/* Compact boxes sit behind their scaled internal edges and child nodes. */}
        {compactContainers.map(renderNode)}

        {/* Expanded, faded, and hidden region boundaries */}
        {sortRegionsOutermostFirst(graph.regions).map((region) => {
          const scale = region.originTransform?.scale ?? 1;
          const isSolid = region.displayMode === 'faded' || region.displayMode === 'hidden';
          const isSelected = selection?.type === 'region' && selection.id === region.id;
          const labelFontSize = 13 * scale;
          const showLabel = labelFontSize * viewport.scale >= MIN_LEGIBLE_SCREEN_FONT_PX;
          return (
            <g
              key={region.id}
              className={cx(
                'region',
                region.displayMode,
                isSelected && 'selected',
              )}
              data-region-id={region.id}
              data-display-mode={region.displayMode}
              style={{ opacity: region.faded ? FADED_OPACITY : 1 }}
            >
              <rect
                className="region-boundary"
                x={region.x}
                y={region.y}
                width={region.width}
                height={region.height}
                rx={10 * scale}
                strokeWidth={(isSelected ? 2.5 : 1.5) * scale}
                strokeDasharray={isSolid ? undefined : `${6 * scale} ${4 * scale}`}
              />
              {showLabel && (
                <text x={region.x + 10 * scale} y={region.y + 18 * scale} fontSize={labelFontSize}>
                  {region.label ?? region.id}
                </text>
              )}
            </g>
          );
        })}

        {/* Transition edges */}
        {drawnEdges.map(({ edge, points }) => {
          const selected = edge.id === selectedEdge?.edge.id;
          const scale = edge.originTransform?.scale ?? 1;
          const path = polylinePath(points);
          const mKey = arrowKey(selected, scale);
          return (
            <g
              key={edge.id}
              className={cx(
                'edge',
                selected && 'selected',
                edge.isRedirected && 'redirected',
                edge.isExternalPlaceholder && 'external-edge',
              )}
              style={{ opacity: edge.faded ? FADED_OPACITY : 1 }}
              data-edge-id={edge.id}
              data-original-source={edge.originalSource}
              data-original-target={edge.originalTarget}
              data-display-source={edge.displaySource}
              data-display-target={edge.displayTarget}
              onPointerDown={(event) => handlers.onEdgePointerDown(event, edge)}
              onDoubleClick={(event) => handlers.onEdgeDoubleClick(event, edge)}
            >
              <title>{`${edge.originalSource} → ${edge.originalTarget}${edge.label ? `：${edge.label}` : ''}`}</title>
              <path
                className="edge-line"
                d={path}
                strokeWidth={(selected ? 2.5 : 1.5) * scale}
                markerEnd={`url(#arrow-${mKey})`}
              />
              <path className="edge-hit" d={path} strokeWidth={14 / viewport.scale} />
            </g>
          );
        })}

        {/* Separate label layer above edge-hit paths so labels remain smoothly draggable */}
        <g className="edge-label-layer">
          {drawnEdges.map(({ edge, points }) => {
            if (!edge.label) return null;
            const scale = edge.originTransform?.scale ?? 1;
            const fontSize = 12 * scale;
            if (fontSize * viewport.scale < MIN_LEGIBLE_SCREEN_FONT_PX) return null;
            const pos = edge.labelPos ?? polylineMidpoint(points);
            return (
              <text
                key={edge.id}
                className="edge-label"
                data-edge-label-id={edge.id}
                x={pos.x}
                y={pos.y - 6 * scale}
                fontSize={fontSize}
                strokeWidth={4 * scale}
                opacity={edge.faded ? FADED_OPACITY : 1}
                pointerEvents="bounding-box"
                onPointerDown={(event) => handlers.onEdgeLabelPointerDown(event, edge, pos)}
                onDoubleClick={(event) => handlers.onEdgeDoubleClick(event, edge)}
              >
                {edge.label}
              </text>
            );
          })}
        </g>

        {/* Ordinary states, collapsed submachine nodes, and external placeholders */}
        {foregroundNodes.map(renderNode)}

        {/* Waypoint drag handles for selected non-redirected edge */}
        {showHandles &&
          selectedEdge.waypoints.map((point, index) => (
            <circle
              key={index}
              className={cx(
                'waypoint',
                selection?.type === 'edge' && selection.waypoint === index && 'active',
              )}
              cx={point.x}
              cy={point.y}
              r={6 / viewport.scale}
              onPointerDown={(event) =>
                handlers.onWaypointPointerDown(event, selectedEdge.edge, selectedEdge.waypoints, index)
              }
              onContextMenu={(event) => handlers.onWaypointContextMenu(event, selectedEdge.edge, index)}
            />
          ))}
      </g>
    </svg>
  );
}
