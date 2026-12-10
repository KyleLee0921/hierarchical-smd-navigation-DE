import { describe, expect, it } from 'vitest';
import {
  clipToOutline,
  contentBoxes,
  drawEdges,
  fitViewport,
  nearestSegmentIndex,
  nearestRegionBoundary,
  screenToWorld,
  zoomAt,
} from '../../src/editor/geometry';
import type { VisibleNode } from '../../src/types/graph';

const box: VisibleNode = { id: 'n', kind: 'state', x: 0, y: 0, width: 100, height: 40, regionId: null };
const proxy: VisibleNode = {
  id: 'r',
  kind: 'collapsed-region',
  x: 0,
  y: 0,
  width: 120,
  height: 50,
  regionId: null,
};

describe('clipToOutline', () => {
  it('stops at the side of a rectangle that faces the target', () => {
    expect(clipToOutline(box, { x: 250, y: 20 })).toEqual({ x: 100, y: 20 });
    const below = clipToOutline(box, { x: 50, y: 200 });
    expect(below.x).toBeCloseTo(50);
    expect(below.y).toBeCloseTo(40);
  });

  it('stops at the rectangular outline of a collapsed state-sized proxy', () => {
    expect(clipToOutline(proxy, { x: 200, y: 25 })).toEqual({ x: 120, y: 25 });
  });
});

describe('viewport', () => {
  it('keeps the point under the cursor fixed while zooming, within limits', () => {
    const view = { x: 10, y: 20, scale: 1 };
    const anchor = { x: 200, y: 100 };
    const zoomed = zoomAt(view, anchor, 2);
    expect(screenToWorld(zoomed, anchor)).toEqual(screenToWorld(view, anchor));
    expect(zoomAt(view, anchor, 10000).scale).toBe(4096);
    expect(zoomAt(view, anchor, 0.001).scale).toBe(0.2);
  });

  it('centers content and shrinks it to fit without enlarging it', () => {
    expect(fitViewport([{ x: 0, y: 0, width: 100, height: 100 }], 500, 300)).toEqual({ x: 200, y: 100, scale: 1 });
    expect(fitViewport([{ x: 0, y: 0, width: 808, height: 100 }], 500, 300).scale).toBe(0.5);
  });

  it('fits a bend that was dragged far outside every state', () => {
    const graph = {
      nodes: [box, { ...box, id: 'm', x: 480 }],
      regions: [],
      edges: [
        {
          id: 'e',
          originalSource: 'n',
          originalTarget: 'm',
          displaySource: 'n',
          displayTarget: 'm',
          waypoints: [{ x: 300, y: -500 }],
          isRedirected: false,
        },
      ],
    };
    const view = fitViewport(contentBoxes(graph), 600, 300);
    const bendOnScreen = -500 * view.scale + view.y;
    expect(bendOnScreen).toBeGreaterThanOrEqual(0);
    expect(bendOnScreen).toBeLessThanOrEqual(300);
  });

  it('shrinks below 0.2 when fitting a very large graph so all nodes stay in view', () => {
    const huge = Array.from({ length: 200 }, (_, i) => ({
      x: i * 180,
      y: (i % 5) * 120,
      width: 120,
      height: 50,
    }));
    const view = fitViewport(huge, 1000, 600);
    expect(view.scale).toBeLessThan(0.2);
    const rightmostOnScreen = (199 * 180 + 120) * view.scale + view.x;
    expect(rightmostOnScreen).toBeLessThanOrEqual(1000);
    // Zooming out from an already-tiny fit stays at current scale without jumping up
    expect(zoomAt(view, { x: 500, y: 300 }, 0.5).scale).toBe(view.scale);
    // Zooming in smoothly increases scale
    expect(zoomAt(view, { x: 500, y: 300 }, 2).scale).toBeGreaterThan(view.scale);
  });
});

describe('region boundary hit testing', () => {
  const region = (id: string, x: number, y: number, width: number, height: number) => ({ id, parentId: null, x, y, width, height });
  it('chooses the closest eligible nested boundary and respects the supplied world tolerance', () => {
    const outer = region('outer', 0, 0, 200, 200);
    const inner = region('inner', 20, 20, 160, 160);
    expect(nearestRegionBoundary([outer, inner], { x: 21, y: 100 }, 4)?.id).toBe('inner');
    expect(nearestRegionBoundary([outer, inner], { x: 21, y: 100 }, 0.5)).toBeNull();
  });
});

describe('edges', () => {
  it('finds the segment a new bend belongs to', () => {
    const line = [
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      { x: 100, y: 100 },
    ];
    expect(nearestSegmentIndex(line, { x: 40, y: 5 })).toBe(0);
    expect(nearestSegmentIndex(line, { x: 98, y: 60 })).toBe(1);
  });

  it('draws opposite redirected edges apart without changing their data', () => {
    const other: VisibleNode = { ...box, id: 'm', x: 300 };
    const redirected = (id: string, from: string, to: string) => ({
      id,
      originalSource: from,
      originalTarget: to,
      displaySource: from,
      displayTarget: to,
      waypoints: [],
      isRedirected: true,
    });
    const [there, back] = drawEdges({
      nodes: [box, other],
      regions: [],
      edges: [redirected('a', 'n', 'm'), redirected('b', 'm', 'n')],
    });
    expect(there.points[1].y).not.toBe(back.points[1].y);
    expect(there.waypoints).toEqual([]);
    expect(back.waypoints).toEqual([]);
  });

  it('gives a self-loop without waypoints a visible loop', () => {
    const [drawn] = drawEdges({
      nodes: [box],
      regions: [],
      edges: [
        {
          id: 'e',
          originalSource: 'n',
          originalTarget: 'n',
          displaySource: 'n',
          displayTarget: 'n',
          waypoints: [],
          isRedirected: false,
        },
      ],
    });
    expect(drawn.waypoints).toHaveLength(2);
    expect(drawn.waypoints.every((point) => point.y < box.y)).toBe(true);
  });
});

it('keeps parallel crossing arrows on the visible outline of a wide hidden region', () => {
  const hidden: VisibleNode = { ...box, id: 'hidden', x: 150, y: -80, width: 900, height: 200, kind: 'boundary-proxy' };
  const drawn = drawEdges({ regions: [], nodes: [box, hidden], edges: ['first', 'second'].map(id => ({
    id, displaySource: 'n', displayTarget: 'hidden', originalSource: 'n', originalTarget: id, isRedirected: true, waypoints: [],
  })) });
  expect(drawn.map(item => item.points.at(-1)!.x)).toEqual([150, 150]);
  expect(drawn[0].points.at(-1)!.y).not.toBe(drawn[1].points.at(-1)!.y);
});
