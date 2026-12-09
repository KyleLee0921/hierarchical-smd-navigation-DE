import { describe, expect, it } from 'vitest';
import {
  moveNode,
  setRegionDisplayMode,
  snapshotLocalLayouts,
  updateEdgeLabelPosition,
} from '../../src/model/graphModel';
import { exportDocument, loadSavedDocument } from '../../src/model/serialization';
import { projectVisibleGraph } from '../../src/model/visibleProjection';
import type { StateMachineDocument } from '../../src/types/graph';

function buildThreeLevelDoc(): StateMachineDocument {
  return snapshotLocalLayouts({
    schemaVersion: '1.0',
    layoutApplied: true,
    nodes: [
      { id: 'ext_start', label: 'Start', x: 0, y: 120, width: 120, height: 50, regionId: null },
      { id: 'ext_retry', label: 'Retry', x: 0, y: 240, width: 120, height: 50, regionId: null },
      { id: 'val', label: 'Validate', x: 240, y: 120, width: 120, height: 50, regionId: 'r_order' },
      { id: 'calc', label: 'Calculate', x: 430, y: 120, width: 120, height: 50, regionId: 'r_pay' },
      { id: 'auth', label: 'Authorize', x: 620, y: 120, width: 120, height: 50, regionId: 'r_settle' },
      { id: 'tx', label: 'Transfer', x: 780, y: 120, width: 120, height: 50, regionId: 'r_settle' },
      { id: 'ext_done', label: 'Shipped', x: 1060, y: 120, width: 120, height: 50, regionId: null },
      { id: 'ext_fail', label: 'Cancelled', x: 1060, y: 240, width: 120, height: 50, regionId: null },
    ],
    edges: [
      { id: 'in1', source: 'ext_start', target: 'val', label: 'submit', waypoints: [] },
      { id: 'in2', source: 'ext_start', target: 'calc', label: 'express', waypoints: [] },
      { id: 'in3', source: 'ext_retry', target: 'auth', label: 'retry', waypoints: [] },
      { id: 'm1', source: 'val', target: 'calc', label: 'ok', waypoints: [] },
      { id: 'm2', source: 'calc', target: 'auth', label: 'pay', waypoints: [] },
      { id: 'm3', source: 'auth', target: 'tx', label: 'clear', waypoints: [{ x: 760, y: 145 }] },
      { id: 'out1', source: 'tx', target: 'ext_done', label: 'done', waypoints: [] },
      { id: 'out2', source: 'val', target: 'ext_fail', label: 'bad', waypoints: [] },
      { id: 'out3', source: 'auth', target: 'ext_fail', label: 'deny', waypoints: [] },
    ],
    regions: [
      { id: 'r_order', submachineId: 'SM-ORDER', label: 'ProcessOrder', parentId: null, x: 200, y: 40, width: 780, height: 220, collapsed: false },
      { id: 'r_pay', submachineId: 'SM-PAY', label: 'Payment', parentId: 'r_order', x: 400, y: 65, width: 550, height: 170, collapsed: false },
      { id: 'r_settle', submachineId: 'SM-SETTLE', label: 'Settlement', parentId: 'r_pay', x: 590, y: 90, width: 335, height: 120, collapsed: false },
    ],
  });
}

describe('Hierarchical SMD Navigation Projection', () => {
  it('collapses a submachine to a state-sized node while preserving all 3 incoming and 3 outgoing endpoints', () => {
    const doc = buildThreeLevelDoc();
    const beforeNodes = structuredClone(doc.nodes);
    const beforeEdges = structuredClone(doc.edges);

    const collapsed = setRegionDisplayMode(doc, 'r_order', 'collapsed');
    const vis = projectVisibleGraph(collapsed, { hierarchyDepth: 3 });

    const proxy = vis.nodes.find((n) => n.id === 'r_order');
    expect(proxy).toMatchObject({ kind: 'collapsed-region', width: 120, height: 50 });
    expect(vis.nodes.some((n) => n.id === 'val' || n.id === 'auth')).toBe(false);

    const incoming = vis.edges.filter((e) => e.displayTarget === 'r_order');
    const outgoing = vis.edges.filter((e) => e.displaySource === 'r_order');
    expect(incoming).toHaveLength(3);
    expect(outgoing).toHaveLength(3);
    expect(incoming.map((e) => e.originalTarget).sort()).toEqual(['auth', 'calc', 'val']);
    expect(outgoing.map((e) => e.originalSource).sort()).toEqual(['auth', 'tx', 'val']);

    // Behavioral model and coordinates are untouched
    expect(collapsed.nodes).toEqual(beforeNodes);
    expect(collapsed.edges).toEqual(beforeEdges);
  });

  it('distinguishes faded, hidden, and collapsed modes cleanly without changing model geometry', () => {
    const doc = buildThreeLevelDoc();
    const origPay = doc.regions.find((r) => r.id === 'r_pay')!;

    const fadedVis = projectVisibleGraph(doc, { modeOverrides: { r_pay: 'faded' } });
    expect(fadedVis.regions.find((r) => r.id === 'r_pay')).toMatchObject({
      displayMode: 'faded',
      width: origPay.width,
      height: origPay.height,
    });
    expect(fadedVis.nodes.find((n) => n.id === 'calc')?.faded).toBe(true);
    expect(fadedVis.nodes.find((n) => n.id === 'val')?.faded).toBe(false);

    const hiddenVis = projectVisibleGraph(doc, { modeOverrides: { r_pay: 'hidden' } });
    expect(hiddenVis.regions.find((r) => r.id === 'r_pay')).toMatchObject({
      displayMode: 'hidden',
      width: origPay.width,
      height: origPay.height,
    });
    expect(hiddenVis.nodes.some((n) => n.id === 'calc')).toBe(false);
    expect(hiddenVis.nodes.find((n) => n.id === 'r_pay')?.kind).toBe('hidden-boundary');
    expect(hiddenVis.edges.find((e) => e.id === 'in2')?.displayTarget).toBe('r_pay');

    const collapsedVis = projectVisibleGraph(doc, { modeOverrides: { r_pay: 'collapsed' } });
    expect(collapsedVis.nodes.find((n) => n.id === 'r_pay')).toMatchObject({
      kind: 'collapsed-region',
      width: 120,
      height: 50,
    });
    expect(origPay.width).toBeGreaterThan(120);
  });

  it('recursively scales nested compact submachines into their containing proxy bounds', () => {
    const doc = buildThreeLevelDoc();
    const before = structuredClone(doc);

    const vis = projectVisibleGraph(doc, {
      modeOverrides: { r_order: 'compact', r_pay: 'compact' },
    });

    const outerProxy = vis.nodes.find((n) => n.id === 'r_order')!;
    const innerProxy = vis.nodes.find((n) => n.id === 'r_pay')!;
    const deepNode = vis.nodes.find((n) => n.id === 'auth')!;
    const deepEdge = vis.edges.find((e) => e.id === 'm3')!;

    expect(outerProxy.kind).toBe('compact-region');
    expect(innerProxy.kind).toBe('compact-region');
    expect(deepNode.originTransform!.scale).toBeLessThan(innerProxy.originTransform!.scale);
    expect(deepEdge.originTransform!.scale).toBeLessThan(1);

    // Inner proxy lies strictly inside outer proxy; deep node lies inside inner proxy
    expect(innerProxy.x).toBeGreaterThanOrEqual(outerProxy.x);
    expect(innerProxy.x + innerProxy.width).toBeLessThanOrEqual(outerProxy.x + outerProxy.width);
    expect(deepNode.x).toBeGreaterThanOrEqual(innerProxy.x);
    expect(deepNode.x + deepNode.width).toBeLessThanOrEqual(innerProxy.x + innerProxy.width);
    expect(doc).toEqual(before);
  });

  it('controls visible hierarchy levels 1, 2, and 3 independently of model structure', () => {
    const doc = buildThreeLevelDoc();

    const d1 = projectVisibleGraph(doc, { hierarchyDepth: 1 });
    expect(d1.nodes.find((n) => n.id === 'r_order')?.kind).toBe('collapsed-region');
    expect(d1.nodes.some((n) => n.id === 'val')).toBe(false);

    const d2 = projectVisibleGraph(doc, { hierarchyDepth: 2 });
    expect(d2.nodes.some((n) => n.id === 'val')).toBe(true);
    expect(d2.nodes.find((n) => n.id === 'r_pay')?.kind).toBe('collapsed-region');
    expect(d2.nodes.some((n) => n.id === 'calc')).toBe(false);

    const d3 = projectVisibleGraph(doc, { hierarchyDepth: 3 });
    expect(d3.nodes.some((n) => n.id === 'calc')).toBe(true);
    expect(d3.nodes.find((n) => n.id === 'r_settle')?.kind).toBe('collapsed-region');
    expect(d3.nodes.some((n) => n.id === 'auth')).toBe(false);
  });

  it('focuses a submachine window and toggles external placeholder connections without mutating model', () => {
    const doc = buildThreeLevelDoc();
    const origEdges = structuredClone(doc.edges);

    const withExt = projectVisibleGraph(doc, {
      focusRegionId: 'r_order',
      hierarchyDepth: 3,
      showExternalConnections: true,
    });
    const extRefs = withExt.nodes.filter((n) => n.kind === 'external-ref');
    expect(extRefs).toHaveLength(6);
    expect(extRefs.filter((n) => n.externalMeta?.direction === 'incoming')).toHaveLength(3);
    expect(extRefs.filter((n) => n.externalMeta?.direction === 'outgoing')).toHaveLength(3);
    expect(extRefs.every((n) => n.externalMeta?.submachineId === 'SM-ORDER')).toBe(true);
    expect(withExt.edges.filter((e) => e.isExternalPlaceholder)).toHaveLength(6);

    const withoutExt = projectVisibleGraph(doc, {
      focusRegionId: 'r_order',
      hierarchyDepth: 3,
      showExternalConnections: false,
    });
    expect(withoutExt.nodes.some((n) => n.kind === 'external-ref')).toBe(false);
    expect(withoutExt.edges.some((e) => e.isExternalPlaceholder)).toBe(false);
    expect(doc.edges).toEqual(origEdges);
  });

  it('preserves expanded region bounds when dragging a depth-collapsed proxy and round-trips navigation state', () => {
    let doc = buildThreeLevelDoc();
    const origBounds = { ...doc.regions.find((r) => r.id === 'r_order')! };
    doc = moveNode(doc, 'r_order', 140, 80);
    doc = updateEdgeLabelPosition(doc, 'm1', { x: 350, y: 95 });
    doc = {
      ...doc,
      navigation: {
        version: 1,
        activeWindowId: 'main-1',
        windows: {
          'main-1': {
            viewport: { x: -30, y: 15, scale: 2.5 },
            hierarchyDepth: 2,
            focusRegionId: null,
            showExternalConnections: true,
            modeOverrides: { r_pay: 'hidden' },
          },
        },
      },
    };

    const reloaded = loadSavedDocument(exportDocument(doc));
    expect(reloaded.regions.find((r) => r.id === 'r_order')).toMatchObject({
      x: origBounds.x,
      y: origBounds.y,
      width: origBounds.width,
      height: origBounds.height,
    });
    expect(reloaded.regions.find((r) => r.id === 'r_order')?.localLayout?.nodes['val']).toBeDefined();
    expect(reloaded.edges.find((e) => e.id === 'm1')?.labelOffset).toEqual({ x: 350, y: 95 });
    expect(reloaded.navigation).toEqual(doc.navigation);
  });
});
