/** Pure drawing geometry: no React, no document mutation. */
import { MAX_DIAGRAM_ZOOM } from '../types/graph';
import type { Point, VisibleEdge, VisibleGraph, VisibleNode, VisibleRegion } from '../types/graph';

/** screen = world * scale + (x, y) */
export interface Viewport {
  x: number;
  y: number;
  scale: number;
}

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface DrawnEdge {
  edge: VisibleEdge;
  /** Bend points as drawn (a self-loop without any gets a default loop). */
  waypoints: Point[];
  /** Full polyline: source outline, bends, target outline. */
  points: Point[];
}

const MIN_SCALE = 0.2;
const MIN_FIT_SCALE = 0.02;
const MAX_SCALE = MAX_DIAGRAM_ZOOM;
const SELF_LOOP_HEIGHT = 36;

// (x, y) is the top-left corner for state and region bounding boxes.
export function boxCenter(box: Box): Point {
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

export function boxContains(box: Box, point: Point): boolean {
  return point.x >= box.x && point.x <= box.x + box.width && point.y >= box.y && point.y <= box.y + box.height;
}

export function screenToWorld(view: Viewport, point: Point): Point {
  return { x: (point.x - view.x) / view.scale, y: (point.y - view.y) / view.scale };
}

/** Zoom while the world point under `anchor` (screen coordinates) stays put. */
export function zoomAt(view: Viewport, anchor: Point, factor: number): Viewport {
  const minScale = Math.min(MIN_SCALE, view.scale);
  const scale = Math.min(MAX_SCALE, Math.max(minScale, view.scale * factor));
  const world = screenToWorld(view, anchor);
  return { scale, x: anchor.x - world.x * scale, y: anchor.y - world.y * scale };
}

/** Center the boxes in a width × height canvas, shrinking (never enlarging) to fit. */
export function fitViewport(boxes: Box[], width: number, height: number, padding = 48): Viewport {
  if (boxes.length === 0 || width <= 0 || height <= 0) return { x: 0, y: 0, scale: 1 };
  const left = Math.min(...boxes.map((box) => box.x));
  const top = Math.min(...boxes.map((box) => box.y));
  const contentWidth = Math.max(1, Math.max(...boxes.map((box) => box.x + box.width)) - left);
  const contentHeight = Math.max(1, Math.max(...boxes.map((box) => box.y + box.height)) - top);
  const scale = Math.max(
    MIN_FIT_SCALE,
    Math.min(1, (width - padding * 2) / contentWidth, (height - padding * 2) / contentHeight),
  );
  return {
    scale,
    x: (width - contentWidth * scale) / 2 - left * scale,
    y: (height - contentHeight * scale) / 2 - top * scale,
  };
}

/** Where the line from the node's center towards `toward` leaves the node's outline. */
export function clipToOutline(node: VisibleNode, toward: Point): Point {
  const center = boxCenter(node);
  const dx = toward.x - center.x;
  const dy = toward.y - center.y;
  if (dx === 0 && dy === 0) return center;
  const ratio = Math.min(node.width / 2 / Math.abs(dx), node.height / 2 / Math.abs(dy));
  // ratio > 1: `toward` is inside the node, so there is no outline to stop at.
  return ratio > 1 ? center : { x: center.x + dx * ratio, y: center.y + dy * ratio };
}

export function selfLoopWaypoints(node: Box, scale = 1): Point[] {
  const y = node.y - SELF_LOOP_HEIGHT * scale;
  return [
    { x: node.x + node.width * 0.2, y },
    { x: node.x + node.width * 0.8, y },
  ];
}

/** Midpoint of a–b pushed sideways. Swapping a and b pushes to the other side. */
export function bentMidpoint(a: Point, b: Point, offset: number): Point {
  const length = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  return {
    x: (a.x + b.x) / 2 - ((b.y - a.y) / length) * offset,
    y: (a.y + b.y) / 2 + ((b.x - a.x) / length) * offset,
  };
}

const LANE_SPACING = 28;

// Collapsing can put several straight edges on the same two shapes, hiding all
// but one. Give each a bend that is drawn only: the data is left alone.
function fanOutRedirected(edges: VisibleEdge[], nodes: Map<string, VisibleNode>): Map<string, Point> {
  const groups = new Map<string, VisibleEdge[]>();
  for (const edge of edges) {
    if (!edge.isRedirected || edge.waypoints.length > 0) continue;
    const key = JSON.stringify([edge.displaySource, edge.displayTarget].sort());
    const group = groups.get(key) ?? [];
    group.push(edge);
    groups.set(key, group);
  }
  const bends = new Map<string, Point>();
  for (const [key, group] of groups) {
    // Measure from the same end for every edge, whichever way each one points.
    const [a, b] = (JSON.parse(key) as string[]).map((id) => nodes.get(id));
    if (group.length < 2 || !a || !b) continue;
    // The midpoint of the two centers may lie inside a wide hidden region.
    // Fan out over the visible gap so each arrow ends on the real boundary.
    const start = clipToOutline(a, boxCenter(b));
    const end = clipToOutline(b, boxCenter(a));
    group.forEach((edge, i) => {
      const offset = (i - (group.length - 1) / 2) * LANE_SPACING * (edge.coordinateTransform?.scale ?? 1);
      bends.set(edge.id, bentMidpoint(start, end, offset));
    });
  }
  return bends;
}

export function drawEdges(graph: VisibleGraph): DrawnEdge[] {
  const nodes = new Map(graph.nodes.map((node) => [node.id, node]));
  const laneBends = fanOutRedirected(graph.edges, nodes);
  return graph.edges.flatMap((edge) => {
    const source = nodes.get(edge.displaySource);
    const target = nodes.get(edge.displayTarget);
    if (!source || !target) return [];
    const waypoints =
      edge.waypoints.length === 0 && source === target ? selfLoopWaypoints(source, edge.coordinateTransform?.scale ?? source.coordinateTransform?.scale ?? 1) : edge.waypoints;
    const laneBend = laneBends.get(edge.id);
    const path = laneBend ? [laneBend] : waypoints;
    const start = clipToOutline(source, path[0] ?? boxCenter(target));
    const end = clipToOutline(target, path[path.length - 1] ?? boxCenter(source));
    return [{ edge, waypoints, points: [start, ...path, end] }];
  });
}

/** Everything "fit to view" has to show: the shapes, and the arrows along the bends they are drawn with. */
export function contentBoxes(graph: VisibleGraph): Box[] {
  const arrows = drawEdges(graph).flatMap(({ points }) => points.map(({ x, y }) => ({ x, y, width: 0, height: 0 })));
  const labels = graph.edges.flatMap(e => e.labelPosition && e.label ? [{ ...e.labelPosition, width: 0, height: 0 }] : []);
  return [...graph.nodes, ...graph.regions, ...arrows, ...labels];
}

export function polylinePath(points: Point[]): string {
  return points.map((point, index) => `${index === 0 ? 'M' : 'L'} ${point.x} ${point.y}`).join(' ');
}

/** Convert compact SVG coordinates back to the source document before editing. */
export function modelPoint(point: Point, transform?: VisibleEdge['coordinateTransform']): Point {
  return transform ? screenToWorld(transform, point) : { ...point };
}

function distanceToSegment(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lengthSquared = dx * dx + dy * dy;
  const t = lengthSquared ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / lengthSquared)) : 0;
  return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
}

export function polylineMidpoint(points: Point[]): Point {
  if (points.length === 0) return { x: 0, y: 0 };
  if (points.length === 1) return { ...points[0] };
  const lengths = points.slice(1).map((point, index) => Math.hypot(point.x - points[index].x, point.y - points[index].y));
  const total = lengths.reduce((sum, length) => sum + length, 0);
  if (!total) return { ...points[0] };
  let remaining = total / 2;
  for (let index = 0; index < lengths.length; index++) {
    const length = lengths[index];
    if (remaining <= length) {
      const from = points[index];
      const to = points[index + 1];
      const ratio = length ? remaining / length : 0;
      return { x: from.x + (to.x - from.x) * ratio, y: from.y + (to.y - from.y) * ratio };
    }
    remaining -= length;
  }
  return { ...points[points.length - 1] };
}

/** Distance to the rectangular outline, including points just outside it. */
export function distanceToBoxBoundary(box: Box, point: Point): number {
  const topLeft = { x: box.x, y: box.y };
  const topRight = { x: box.x + box.width, y: box.y };
  const bottomRight = { x: box.x + box.width, y: box.y + box.height };
  const bottomLeft = { x: box.x, y: box.y + box.height };
  return Math.min(
    distanceToSegment(point, topLeft, topRight),
    distanceToSegment(point, topRight, bottomRight),
    distanceToSegment(point, bottomRight, bottomLeft),
    distanceToSegment(point, bottomLeft, topLeft),
  );
}

export function nearestRegionBoundary(regions: VisibleRegion[], point: Point, tolerance: number): VisibleRegion | null {
  let nearest: VisibleRegion | null = null;
  let nearestDistance = tolerance;
  for (const region of regions) {
    if (region.displayMode === 'compact' || region.displayMode === 'collapsed') continue;
    const distance = distanceToBoxBoundary(region, point);
    if (distance < nearestDistance) {
      nearest = region;
      nearestDistance = distance;
    }
  }
  return nearest;
}

/**
 * Index of the polyline segment closest to `point`. For an edge polyline this is
 * also the position in `waypoints` where a new bend at `point` belongs.
 */
export function nearestSegmentIndex(points: Point[], point: Point): number {
  let best = 0;
  let bestDistance = Infinity;
  for (let i = 0; i + 1 < points.length; i++) {
    const distance = distanceToSegment(point, points[i], points[i + 1]);
    if (distance < bestDistance) {
      best = i;
      bestDistance = distance;
    }
  }
  return best;
}
