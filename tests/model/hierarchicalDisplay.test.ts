import { describe, expect, it } from 'vitest';
import { exportDocument, loadSavedDocument } from '../../src/model/serialization';
import { projectVisibleGraph } from '../../src/model/visibleProjection';
import { captureLocalLayouts, moveEdgeLabel, moveNode, setRegionDisplayMode } from '../../src/model/graphModel';
import type { StateMachineDocument } from '../../src/types/graph';

function fixture(): StateMachineDocument {
  return captureLocalLayouts({
    schemaVersion: '1.0', layoutApplied: true,
    nodes: [
      { id: 'outside-in', x: 0, y: 90, width: 120, height: 50, regionId: null },
      { id: 'outside-out', x: 900, y: 90, width: 120, height: 50, regionId: null },
      { id: 'mid', x: 320, y: 90, width: 120, height: 50, regionId: 'outer' },
      { id: 'deep-a', x: 500, y: 90, width: 120, height: 50, regionId: 'inner' },
      { id: 'deep-b', x: 680, y: 90, width: 120, height: 50, regionId: 'inner' },
    ],
    edges: [
      { id: 'in-1', source: 'outside-in', target: 'mid', waypoints: [] },
      { id: 'in-2', source: 'outside-in', target: 'deep-a', waypoints: [] },
      { id: 'in-3', source: 'outside-in', target: 'deep-b', waypoints: [] },
      { id: 'out-1', source: 'mid', target: 'outside-out', waypoints: [] },
      { id: 'out-2', source: 'deep-a', target: 'outside-out', waypoints: [] },
      { id: 'out-3', source: 'deep-b', target: 'outside-out', waypoints: [] },
      { id: 'internal', source: 'deep-a', target: 'deep-b', waypoints: [] },
    ],
    regions: [
      { id: 'outer', submachineId: 'SM-outer', parentId: null, x: 280, y: 30, width: 580, height: 200, collapsed: false },
      { id: 'inner', submachineId: 'SM-inner', parentId: 'outer', x: 460, y: 50, width: 400, height: 140, collapsed: false },
    ],
  });
}

describe('hierarchical presentation projection', () => {
  it('collapses many boundary edges through one state-sized proxy without changing model endpoints', () => {
    const original = fixture();
    const beforeNodes = structuredClone(original.nodes);
    const beforeEdges = structuredClone(original.edges);
    const collapsed = setRegionDisplayMode(original, 'inner', 'collapsed');
    const visible = projectVisibleGraph(collapsed, { hierarchyDepth: 3 });
    expect(visible.nodes.find((node) => node.id === 'inner')).toMatchObject({ kind: 'collapsed-region', width: 120, height: 50 });
    expect(visible.edges.filter((edge) => edge.isRedirected)).toHaveLength(4);
    expect(visible.edges.find((edge) => edge.id === 'in-2')).toMatchObject({ originalSource: 'outside-in', originalTarget: 'deep-a', displayTarget: 'inner' });
    expect(collapsed.nodes).toEqual(beforeNodes);
    expect(collapsed.edges).toEqual(beforeEdges);
    expect(collapsed.regions.find((region) => region.id === 'inner')?.displayMode).toBe('collapsed');
  });

  it('fades content and changes its boundary to solid; hide retains geometry and redirects boundary endpoints', () => {
    const original = fixture();
    const faded = projectVisibleGraph(setRegionDisplayMode(original, 'inner', 'faded'), { hierarchyDepth: 3 });
    expect(faded.regions.find((region) => region.id === 'inner')).toMatchObject({ displayMode: 'faded', opacity: 1 });
    expect(faded.nodes.find((node) => node.id === 'deep-a')?.opacity).toBe(0.24);
    const hidden = projectVisibleGraph(setRegionDisplayMode(original, 'inner', 'hidden'), { hierarchyDepth: 3 });
    expect(hidden.regions.find((region) => region.id === 'inner')).toMatchObject({ displayMode: 'hidden', width: original.regions.find((region) => region.id === 'inner')?.width });
    expect(hidden.nodes.some((node) => node.id === 'deep-a')).toBe(false);
    expect(hidden.nodes.find((node) => node.id === 'inner')?.kind).toBe('boundary-proxy');
    expect(hidden.edges.find((edge) => edge.id === 'in-2')?.displayTarget).toBe('inner');
    expect(projectVisibleGraph(setRegionDisplayMode(original, 'inner', 'expanded'), { hierarchyDepth: 3 }).nodes.some((node) => node.id === 'deep-a')).toBe(true);
  });

  it('compact mode recursively projects child coordinates while keeping model geometry unchanged', () => {
    const original = fixture();
    const before = structuredClone(original.nodes);
    const compact = projectVisibleGraph(setRegionDisplayMode(original, 'outer', 'compact'), { hierarchyDepth: 3 });
    expect(compact.nodes.find((node) => node.id === 'outer')?.kind).toBe('compact-region');
    expect(compact.nodes.find((node) => node.id === 'deep-a')).toBeDefined();
    expect(compact.nodes.find((node) => node.id === 'deep-a')?.coordinateTransform?.scale).toBeLessThan(1);
    expect(compact.edges.find((edge) => edge.id === 'internal')?.coordinateTransform?.scale).toBeLessThan(1);
    expect(original.nodes).toEqual(before);
  });

  it('depth 1, 2, and 3 controls nested expansion without mutating hierarchy', () => {
    const original = fixture();
    const hierarchy = original.regions.map(({ id, parentId }) => [id, parentId]);
    expect(projectVisibleGraph(original, { hierarchyDepth: 1 }).nodes.some((node) => node.id === 'mid')).toBe(false);
    expect(projectVisibleGraph(original, { hierarchyDepth: 2 }).nodes.some((node) => node.id === 'mid')).toBe(true);
    expect(projectVisibleGraph(original, { hierarchyDepth: 2 }).nodes.some((node) => node.id === 'deep-a')).toBe(false);
    expect(projectVisibleGraph(original, { hierarchyDepth: 3 }).nodes.some((node) => node.id === 'deep-a')).toBe(true);
    expect(original.regions.map(({ id, parentId }) => [id, parentId])).toEqual(hierarchy);
  });

  it('uses external navigation placeholders per real crossing transition and can hide them', () => {
    const original = fixture();
    const shown = projectVisibleGraph(original, { focusedSubmachineId: 'inner', hierarchyDepth: 3, showExternalConnections: true });
    const placeholders = shown.nodes.filter((node) => node.kind === 'external-placeholder');
    expect(placeholders).toHaveLength(4);
    expect(new Set(placeholders.map((node) => node.external?.originalTransitionId)).size).toBe(4);
    expect(placeholders.every((node) => node.external?.containingSubmachineId === 'SM-inner')).toBe(true);
    expect(shown.edges.filter((edge) => edge.isPeripheral)).toHaveLength(4);
    const hidden = projectVisibleGraph(original, { focusedSubmachineId: 'inner', hierarchyDepth: 3, showExternalConnections: false });
    expect(hidden.nodes.some((node) => node.kind === 'external-placeholder')).toBe(false);
    expect(hidden.edges.some((edge) => edge.isPeripheral)).toBe(false);
    expect(original.edges.map(({ id, source, target }) => [id, source, target])).toEqual(fixture().edges.map(({ id, source, target }) => [id, source, target]));
  });

  it('survives repeated display-mode changes without changing graph or hierarchy semantics', () => {
    let current = fixture();
    const model = {
      nodes: structuredClone(current.nodes),
      edges: structuredClone(current.edges),
      regions: current.regions.map(({ id, submachineId, parentId, x, y, width, height }) => ({ id, submachineId, parentId, x, y, width, height })),
    };
    for (const mode of ['faded', 'hidden', 'expanded', 'collapsed', 'expanded', 'compact', 'expanded', 'hidden', 'expanded'] as const) {
      current = setRegionDisplayMode(current, 'inner', mode);
      projectVisibleGraph(current, { hierarchyDepth: 3 });
      expect(current.nodes).toEqual(model.nodes);
      expect(current.edges).toEqual(model.edges);
      expect(current.regions.map(({ id, submachineId, parentId, x, y, width, height }) => ({ id, submachineId, parentId, x, y, width, height }))).toEqual(model.regions);
    }
  });

  it('round-trips display modes, local layout, and independent per-window view state', () => {
    const original = setRegionDisplayMode(fixture(), 'inner', 'faded');
    const withView: StateMachineDocument = {
      ...original,
      presentation: { version: 1, views: { main: { viewport: { x: -12, y: 34, scale: 1.8 }, hierarchyDepth: 2, showExternalConnections: false, displayOverrides: { inner: 'hidden' } } } },
    };
    const loaded = loadSavedDocument(exportDocument(withView));
    expect(loaded.regions.find((region) => region.id === 'inner')?.displayMode).toBe('faded');
    expect(loaded.regions.find((region) => region.id === 'inner')?.localLayout?.nodes['deep-a']).toBeDefined();
    expect(loaded.presentation?.views.main).toEqual(withView.presentation?.views.main);
  });

  it('moves a transition label as presentation geometry without changing its endpoints', () => {
    const original = fixture();
    const moved = moveEdgeLabel(original, 'internal', { x: 540, y: 180 });
    expect(moved.edges.find((edge) => edge.id === 'internal')).toMatchObject({
      source: 'deep-a', target: 'deep-b', labelPosition: { x: 540, y: 180 },
    });
    expect(original.edges.find((edge) => edge.id === 'internal')?.labelPosition).toBeUndefined();
  });
});


describe('navigation regressions', () => {
  it('keeps individual window mode overrides independent and does not change the document', () => {
    const doc = fixture();
    const before = structuredClone(doc);
    const first = projectVisibleGraph(doc, { hierarchyDepth: 3, displayOverrides: { inner: 'hidden' } });
    const second = projectVisibleGraph(doc, { hierarchyDepth: 3, displayOverrides: { inner: 'expanded' } });
    expect(first.nodes.some((node) => node.id === 'deep-a')).toBe(false);
    expect(second.nodes.some((node) => node.id === 'deep-a')).toBe(true);
    expect(doc).toEqual(before);
  });

  it('allows dragging a proxy produced only by depth without changing the saved expanded bounds', () => {
    const doc = fixture();
    const before = doc.regions.find((region) => region.id === 'outer')!;
    const moved = moveNode(doc, 'outer', 50, 60);
    const proxy = projectVisibleGraph(moved, { hierarchyDepth: 1 }).nodes.find((node) => node.id === 'outer');
    expect(proxy).toMatchObject({ x: 50, y: 60, width: 120, height: 50 });
    const expanded = projectVisibleGraph(moved, { hierarchyDepth: 3 });
    expect(expanded.regions.find((region) => region.id === 'outer')).toMatchObject({ x: before.x, y: before.y, width: before.width, height: before.height });
    expect(moved.nodes).toEqual(doc.nodes);
    expect(moved.edges).toEqual(doc.edges);
  });

  it('routes crossings to the outermost compact barrier and transforms hidden boundary proxies', () => {
    const doc = fixture();
    const projected = projectVisibleGraph(doc, { hierarchyDepth: 3, displayOverrides: { outer: 'compact', inner: 'hidden' } });
    expect(projected.edges.find((edge) => edge.id === 'in-2')).toMatchObject({ originalTarget: 'deep-a', displayTarget: 'outer' });
    const hidden = projected.nodes.find((node) => node.id === 'inner')!;
    const compact = projected.nodes.find((node) => node.id === 'outer')!;
    expect(hidden.kind).toBe('boundary-proxy');
    expect(hidden.x).toBeGreaterThanOrEqual(compact.x);
    expect(hidden.x + hidden.width).toBeLessThanOrEqual(compact.x + compact.width);
  });

  it('keeps doubly compacted nodes inside their own proxy and preserves model geometry', () => {
    const doc = fixture();
    const before = structuredClone(doc);
    const projected = projectVisibleGraph(doc, { hierarchyDepth: 3, displayOverrides: { outer: 'compact', inner: 'compact' } });
    const child = projected.nodes.find((node) => node.id === 'deep-a')!;
    const proxy = projected.nodes.find((node) => node.id === 'inner')!;
    expect(child.x).toBeGreaterThanOrEqual(proxy.x);
    expect(child.y).toBeGreaterThanOrEqual(proxy.y);
    expect(child.x + child.width).toBeLessThanOrEqual(proxy.x + proxy.width);
    expect(child.y + child.height).toBeLessThanOrEqual(proxy.y + proxy.height);
    expect(doc).toEqual(before);
  });

  it('never applies a saved internal label position to a redirected crossing', () => {
    const doc = moveEdgeLabel(fixture(), 'in-2', { x: 9999, y: 9999 });
    const projected = projectVisibleGraph(doc, { hierarchyDepth: 1 });
    expect(projected.edges.find((edge) => edge.id === 'in-2')?.labelPosition).toBeUndefined();
    expect(doc.edges.find((edge) => edge.id === 'in-2')?.labelPosition).toEqual({ x: 9999, y: 9999 });
  });
});

describe('focused view is a new hierarchy root', () => {
  it('shows real nested states and every drawn endpoint even under a collapsed grandparent', () => {
    const doc = setRegionDisplayMode(fixture(), 'outer', 'collapsed');
    const graph = projectVisibleGraph(doc, { focusedSubmachineId: 'inner', hierarchyDepth: 1 });
    expect(graph.nodes.filter(n => n.kind === 'state').map(n => n.id)).toEqual(['deep-a', 'deep-b']);
    expect(graph.edges).toHaveLength(5);
    const ids = new Set(graph.nodes.map(n => n.id));
    expect(graph.edges.every(e => ids.has(e.displaySource) && ids.has(e.displayTarget))).toBe(true);
    expect(graph.edges.find(e => e.id === 'internal')).toMatchObject({ displaySource: 'deep-a', displayTarget: 'deep-b' });
  });

  it('fades only transitions internal to a faded region', () => {
    const graph = projectVisibleGraph(fixture(), { displayOverrides: { inner: 'faded' } });
    expect(graph.edges.find(e => e.id === 'internal')?.opacity).toBe(0.24);
    expect(graph.edges.find(e => e.id === 'in-2')?.opacity).toBe(1);
  });
});
