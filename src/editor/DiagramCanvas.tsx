/** SVG rendering of a VisibleGraph. Stateless: all behaviour comes in through `handlers`. */
import { useMemo, type MouseEvent, type PointerEvent, type Ref } from 'react';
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

const markerScaleKey = (scale: number) => scale === 1 ? '1.000' : String(scale);

const classes = (...names: (string | false | undefined)[]) => names.filter(Boolean).join(' ');

/** Parents first, so that nested regions are painted (and right-clicked) on top. */
function outermostFirst(regions: VisibleRegion[]): VisibleRegion[] {
  const byId = new Map(regions.map((region) => [region.id, region]));
  const depth = (region: VisibleRegion) => {
    let count = 0;
    for (let id = region.parentId; id && count < regions.length; id = byId.get(id)?.parentId ?? null) count++;
    return count;
  };
  return [...regions].sort((a, b) => depth(a) - depth(b));
}

function ArrowHead({ id, size, selected }: { id: string; size: number; selected: boolean }) {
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
  const edges = useMemo(() => drawEdges(graph), [graph]);
  const markerDefinitions = new Map<string, { id: string; size: number; selected: boolean }>();
  for (const { edge } of edges) {
    const selected = edge.id === (selection?.type === 'edge' ? selection.id : null);
    const scale = edge.coordinateTransform?.scale ?? 1;
    const key = `${selected ? 'selected' : 'normal'}-${markerScaleKey(scale)}`;
    if (!markerDefinitions.has(key)) markerDefinitions.set(key, { id: `arrow-${key}`, size: 10 * scale, selected });
  }
  const selectedEdge = selection?.type === 'edge' ? edges.find((item) => item.edge.id === selection.id) : undefined;
  const showHandles = mode === 'select' && selectedEdge && !selectedEdge.edge.isRedirected;

  const compactParents = new Map<string, string | null>([
    ...graph.regions.map((region): [string, string | null] => [region.id, region.parentId]),
    ...graph.nodes.filter((node) => node.kind === 'compact-region').map((node): [string, string | null] => [node.id, node.regionId]),
  ]);
  const compactDepth = (node: VisibleNode) => {
    let depth = 0;
    for (let id = node.regionId; id && depth < compactParents.size; id = compactParents.get(id) ?? null) depth++;
    return depth;
  };
  const compactNodes = graph.nodes.filter((node) => node.kind === 'compact-region').sort((a, b) => compactDepth(a) - compactDepth(b));
  const renderNode = (node: VisibleNode) => {
    const center = boxCenter(node);
    const label = node.label ?? node.id;
    const scale = node.coordinateTransform?.scale ?? 1;
    // Long names stay within the proxy. Hovering the existing title shows the full ID.
    const labelSize = Math.min(13 * scale, (node.width - 10 * scale) /
      Math.max(1, Array.from(label).reduce((n, ch) => n + (ch.charCodeAt(0) > 255 ? 1 : 0.57), 0)));
    return (
      <g
        key={node.id}
        className={classes(
          'node',
          node.kind === 'state' ? 'state' : node.kind,
          node.isUserCreated && 'user-created',
          selection?.type === 'node' && selection.id === node.id && 'selected',
          pendingSource === node.id && 'pending',
        )}
        style={{ opacity: node.opacity ?? 1 }}
        data-node-id={node.id}
        data-external-state-id={node.external?.originalExternalStateId}
        data-external-transition-id={node.external?.originalTransitionId}
        data-internal-endpoint-id={node.external?.internalEndpointId}
        data-external-direction={node.external?.direction}
        data-containing-submachine-id={node.external?.containingSubmachineId}
        onPointerDown={(event) => handlers.onNodePointerDown(event, node)}
        onContextMenu={(event) => handlers.onNodeContextMenu(event, node)}
      >
        <title>{node.external ? `${label} [${node.external.originalExternalStateId}] · ${node.external.direction} · ${node.external.originalTransitionId} → internal endpoint ${node.external.internalEndpointId}` : `${label} (${Math.round(node.x)}, ${Math.round(node.y)})`}</title>
        {node.kind === 'boundary-proxy' ? null : node.kind === 'collapsed-region' || node.kind === 'compact-region' ? (
          <>
            <rect className="submachine-proxy" strokeDasharray={node.kind === 'compact-region' ? `${3 * (node.coordinateTransform?.scale ?? 1)} ${2 * (node.coordinateTransform?.scale ?? 1)}` : undefined} x={node.x} y={node.y} width={node.width} height={node.height} rx={8 * (node.coordinateTransform?.scale ?? 1)} strokeWidth={3 * (node.coordinateTransform?.scale ?? 1)} />
            {node.kind === 'collapsed-region' && <text className="expand-icon" x={center.x - node.width / 2 + 12 * (node.coordinateTransform?.scale ?? 1)} y={center.y - 12 * (node.coordinateTransform?.scale ?? 1)} fontSize={16 * (node.coordinateTransform?.scale ?? 1)}>
              ⊕
            </text>}
            <text x={center.x} y={node.kind === 'compact-region' ? node.y - 10 * (node.coordinateTransform?.scale ?? 1) : center.y + 5 * (node.coordinateTransform?.scale ?? 1)} fontSize={labelSize}>
              {label}
            </text>
          </>
        ) : (
          <>
            <rect className={node.kind === 'external-placeholder' ? 'placeholder-box' : undefined} x={node.x} y={node.y} width={node.width} height={node.height} rx={8 * (node.coordinateTransform?.scale ?? 1)} strokeWidth={(selection?.type === 'node' && selection.id === node.id || pendingSource === node.id ? 3 : 1.5) * (node.coordinateTransform?.scale ?? 1)} />
            <text x={center.x} y={center.y} fontSize={labelSize}>
              {label}
            </text>
          </>
        )}
      </g>
    );
  };

  return (
    <svg
      ref={svgRef}
      className={`diagram-canvas mode-${mode}`}
      aria-label="狀態機畫布"
      tabIndex={0}
      onPointerDown={handlers.onBackgroundPointerDown}
      onContextMenu={handlers.onBackgroundContextMenu}
    >
      <defs>
        {[...markerDefinitions.values()].map((marker) => <ArrowHead key={marker.id} {...marker} />)}
      </defs>
      <g transform={`translate(${viewport.x} ${viewport.y}) scale(${viewport.scale})`}>
        {/* Compact enclosures must be behind their internal edges and nodes. */}
        {compactNodes.map(renderNode)}
        {outermostFirst(graph.regions).map((region) => (
          <g
            key={region.id}
            className={classes(
              'region',
              region.displayMode,
              selection?.type === 'region' && selection.id === region.id && 'selected',
            )}
            data-region-id={region.id}
            data-nested={Boolean(region.parentId)}
            style={{ opacity: region.opacity ?? 1 }}
          >
            {region.displayMode !== 'compact' && (
              <>
                {(() => {
                  const scale = region.coordinateTransform?.scale ?? 1;
                  return <>
                <rect
                  x={region.x}
                  y={region.y}
                  width={region.width}
                  height={region.height}
                  rx={10 * scale}
                  strokeWidth={1.5 * scale}
                  strokeDasharray={region.displayMode === 'hidden' || region.displayMode === 'faded' ? undefined : `${6 * scale} ${4 * scale}`}
                  className="region-boundary"
                />
                <text x={region.x + 10 * scale} y={region.y + 18 * scale} fontSize={13 * scale}>
                  {region.label ?? region.id}
                </text>
                  </>;
                })()}
              </>
            )}
          </g>
        ))}

        {edges.map(({ edge, points }) => {
          const selected = edge.id === selectedEdge?.edge.id;
          const path = polylinePath(points);
          const transformScale = edge.coordinateTransform?.scale ?? 1;
          const markerKey = `${selected ? 'selected' : 'normal'}-${markerScaleKey(transformScale)}`;
          return (
            <g
              key={edge.id}
              className={classes('edge', selected && 'selected', edge.isRedirected && 'redirected', edge.isPeripheral && 'peripheral')}
              style={{ opacity: edge.opacity ?? 1 }}
              data-edge-id={edge.id}
              data-original-source={edge.originalSource}
              data-original-target={edge.originalTarget}
              data-display-source={edge.displaySource}
              data-display-target={edge.displayTarget}
              onPointerDown={(event) => handlers.onEdgePointerDown(event, edge)}
              onDoubleClick={(event) => handlers.onEdgeDoubleClick(event, edge)}
            >
              <title>{`${edge.originalSource} → ${edge.originalTarget}${edge.label ? `：${edge.label}` : ''}`}</title>
              <path className="edge-line" d={path} strokeWidth={(selected ? 2.5 : 1.5) * transformScale} markerEnd={`url(#arrow-${markerKey})`} />
              {/* Wide invisible stroke so thin lines are easy to hit at any zoom. */}
              <path className="edge-hit" d={path} strokeWidth={14 / viewport.scale} />

            </g>
          );
        })}

        {/* A separate label layer prevents later transparent edge-hit paths from stealing drags. */}
        <g className="edge-label-layer">
          {edges.map(({ edge, points }) => {
            if (!edge.label) return null;
            const transformScale = edge.coordinateTransform?.scale ?? 1;
            const labelPosition = edge.labelPosition ?? polylineMidpoint(points);
            return <text key={edge.id} data-edge-label-id={edge.id} className="edge-label"
              x={labelPosition.x} y={labelPosition.y - 6 * transformScale}
              fontSize={12 * transformScale} strokeWidth={4 * transformScale}
              opacity={edge.opacity ?? 1} pointerEvents="bounding-box"
              onPointerDown={(event) => handlers.onEdgeLabelPointerDown(event, edge, labelPosition)}
              onDoubleClick={(event) => handlers.onEdgeDoubleClick(event, edge)}>{edge.label}</text>;
          })}
        </g>

        {graph.nodes.filter((node) => node.kind !== 'compact-region').map(renderNode)}

        {showHandles &&
          selectedEdge.waypoints.map((point, index) => (
            <circle
              key={index}
              className={classes('waypoint', selection?.type === 'edge' && selection.waypoint === index && 'active')}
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
