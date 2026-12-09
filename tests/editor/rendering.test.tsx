/** Static markup checks; the test environment is plain node (no DOM). */
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { backend } from '../../src/editor/backend';
import { DiagramCanvas, type CanvasHandlers } from '../../src/editor/DiagramCanvas';
import type { Selection } from '../../src/editor/useDiagramInteraction';
import type { LayoutComparison, LayoutMetrics, StateMachineDocument } from '../../src/types/graph';
import { MetricsPanel } from '../../src/ui/MetricsPanel';
import { sampleDoc } from './sampleDoc';

const noop = () => {};
const handlers: CanvasHandlers = {
  onBackgroundPointerDown: noop,
  onBackgroundContextMenu: noop,
  onNodePointerDown: noop,
  onNodeContextMenu: noop,
  onEdgePointerDown: noop,
  onEdgeDoubleClick: noop,
  onEdgeLabelPointerDown: noop,
  onWaypointPointerDown: noop,
  onWaypointContextMenu: noop,
};

const draw = (
  doc: StateMachineDocument,
  selection: Selection | null = null,
  viewport = { x: 0, y: 0, scale: 1 },
) =>
  renderToStaticMarkup(
    <DiagramCanvas
      graph={backend.projectVisibleGraph(doc)}
      viewport={viewport}
      selection={selection}
      mode="select"
      pendingSource={null}
      handlers={handlers}
    />,
  );

const collapsedDoc = () => backend.toggleRegionCollapse(sampleDoc(), 'work', true);

describe('DiagramCanvas', () => {
  it('draws expanded regions dashed, states as rectangles and edges with arrows', () => {
    const html = draw(sampleDoc());
    expect(html).toContain('stroke-dasharray="6 4"');
    expect(html).toContain('data-node-id="load"');
    expect(html).toContain('marker-end="url(#arrow-std-1)"');
    expect(html).not.toContain('<circle');
  });

  it('draws a collapsed submachine as a thick-bordered state-sized box and hides its contents', () => {
    const html = draw(collapsedDoc());
    expect(html).toContain('class="submachine-box"');
    expect(html).toContain('stroke-width="3"');
    expect(html).not.toContain('data-node-id="load"');
    expect(html).not.toContain('stroke-dasharray');
  });

  it('renders faded and hidden modes with solid boundaries and proper opacity/visibility', () => {
    const fadedHtml = draw(backend.setRegionDisplayMode(sampleDoc(), 'work', 'faded'));
    expect(fadedHtml).toContain('class="region faded"');
    expect(fadedHtml).toContain('opacity:0.25');
    expect(fadedHtml).toContain('data-node-id="load"');

    const hiddenHtml = draw(backend.setRegionDisplayMode(sampleDoc(), 'work', 'hidden'));
    expect(hiddenHtml).toContain('class="region hidden"');
    expect(hiddenHtml).not.toContain('data-node-id="load"');
  });

  it('paints compact containers behind internal edges and places edge labels above edge-hit paths', () => {
    const compact = backend.setRegionDisplayMode(sampleDoc(), 'work', 'compact');
    compact.edges.find((e) => e.id === 'inner')!.label = 'step';
    const html = draw(compact);
    expect(html.indexOf('data-node-id="work"')).toBeLessThan(html.indexOf('data-edge-id="inner"'));
    expect(html.lastIndexOf('class="edge-hit"')).toBeLessThan(html.indexOf('data-edge-label-id="inner"'));
  });

  it('marks a selected region boundary with the selected class', () => {
    const html = draw(sampleDoc(), { type: 'region', id: 'work' });
    expect(html).toContain('class="region expanded selected"');
  });

  it('offers bend handles for a selected edge, but not for a redirected one', () => {
    const selection: Selection = { type: 'edge', id: 'leave', waypoint: null };
    expect(draw(sampleDoc(), selection)).toContain('class="waypoint"');
    expect(draw(collapsedDoc(), selection)).not.toContain('class="waypoint"');
  });
});

describe('MetricsPanel', () => {
  const metrics: LayoutMetrics = {
    edgeCrossings: 2,
    nodeOverlaps: 0,
    totalEdgeLength: 100.4,
    totalBends: 3,
    boundingWidth: 10,
    boundingHeight: 10,
    boundingArea: 100,
    aspectRatio: 1,
  };

  it('shows the crossing reduction as a count and a percentage', () => {
    const comparison: LayoutComparison = {
      baseline: { ...metrics, edgeCrossings: 8 },
      optimized: metrics,
      crossingReductionCount: 6,
      crossingReductionPercent: 75,
    };
    const html = renderToStaticMarkup(<MetricsPanel current={metrics} comparison={comparison} />);
    expect(html).toContain('交叉減少 6（75.0%）');
  });

  it('explains why there is no comparison after loading a saved file', () => {
    const html = renderToStaticMarkup(<MetricsPanel current={metrics} comparison={null} />);
    expect(html).toContain('載入儲存檔不會執行排版');
  });
});
