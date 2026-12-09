/**
 * Shared Graph, Layout, Metrics, Navigation, and Serialization contracts.
 *
 * Strictly separates behavioral graph semantics from visual presentation so that:
 * - StateMachineDocument (UnderlyingGraph) holds complete original states, transitions,
 *   parent-child hierarchy, saved coordinates, waypoints, and optional navigation state.
 * - VisibleGraph is a pure derived projection computed from the document + window view state.
 */

export interface Point {
  x: number;
  y: number;
}

export interface RectBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface AffineTransform {
  scale: number;
  tx: number;
  ty: number;
}

export const DEFAULT_STATE_WIDTH = 120;
export const DEFAULT_STATE_HEIGHT = 50;
export const MAX_VIEWPORT_SCALE = 4096;

export type RegionDisplayMode = 'expanded' | 'collapsed' | 'faded' | 'hidden' | 'compact';

export interface LocalRegionLayout {
  version: 1;
  /** Child node positions relative to the containing region's top-left (x, y). */
  nodes: Record<string, RectBox>;
  /** Descendant region boxes relative to the containing region's top-left (x, y). */
  regions: Record<string, RectBox>;
  /** Internal transition waypoints relative to the containing region's top-left (x, y). */
  edgeWaypoints: Record<string, Point[]>;
}

export interface StateNode {
  id: string;
  label?: string;
  x: number;
  y: number;
  width: number;
  height: number;
  regionId: string | null;
  isUserCreated?: boolean;
}

export interface TransitionEdge {
  id: string;
  source: string;
  target: string;
  label?: string;
  /** Presentation-only custom label position in world coordinates. */
  labelOffset?: Point;
  waypoints: Point[];
  isUserCreated?: boolean;
}

export interface RegionNode {
  id: string;
  /** Stable submachine identifier (defaults to `id` for legacy documents). */
  submachineId?: string;
  label?: string;
  parentId: string | null;
  x: number;
  y: number;
  width: number;
  height: number;
  /** Legacy compatibility flag synchronized with `displayMode === 'collapsed'`. */
  collapsed: boolean;
  /** Current saved display mode for this submachine. */
  displayMode?: RegionDisplayMode;
  /** Local coordinates relative to this submachine's origin. */
  localLayout?: LocalRegionLayout;
  /** Center position of the collapsed/compact proxy node; defaults to region center. */
  collapsedPosition?: Point;
  /** Legacy circular proxy radius retained for schema 1.0 compatibility. */
  collapsedRadius?: number;
}

export interface ViewportState {
  x: number;
  y: number;
  scale: number;
}

export interface WindowNavigationState {
  viewport: ViewportState;
  hierarchyDepth: 1 | 2 | 3;
  focusRegionId: string | null;
  showExternalConnections: boolean;
  /** Window-local per-submachine display overrides (never mutate the behavioral model). */
  modeOverrides: Record<string, RegionDisplayMode>;
}

export interface NavigationPersistence {
  version: 1;
  activeWindowId?: string;
  windows: Record<string, WindowNavigationState>;
}

export interface StateMachineDocument {
  schemaVersion: '1.0';
  /** True when coordinates are finalized/saved; Load must NEVER auto-relayout if true. */
  layoutApplied: boolean;
  nodes: StateNode[];
  edges: TransitionEdge[];
  regions: RegionNode[];
  /** Optional additive presentation & multi-window navigation state. */
  navigation?: NavigationPersistence;
  metadata?: Record<string, unknown>;
}

/** Standard external input format (from upstream groups, before initial layout). */
export interface ExternalNodeInput {
  id: string;
  label?: string;
  regionId?: string | null;
  width?: number;
  height?: number;
}

export interface ExternalEdgeInput {
  id?: string;
  source: string;
  target: string;
  label?: string;
  labelOffset?: Point;
}

export interface ExternalRegionInput {
  id: string;
  submachineId?: string;
  label?: string;
  parent?: string | null;
  parentId?: string | null;
  children?: string[];
  displayMode?: RegionDisplayMode;
}

export interface ExternalGraphInput {
  nodes: ExternalNodeInput[];
  edges: ExternalEdgeInput[];
  regions?: ExternalRegionInput[];
  metadata?: Record<string, unknown>;
}

export interface ExternalConnectionMetadata {
  externalStateId: string;
  transitionId: string;
  internalStateId: string;
  direction: 'incoming' | 'outgoing';
  submachineId: string;
}

export type VisibleNodeKind =
  | 'state'
  | 'collapsed-region'
  | 'compact-region'
  | 'hidden-boundary'
  | 'external-ref';

/** Visible projection types rendered by the Interactive Editor. */
export interface VisibleNode {
  id: string;
  label?: string;
  kind: VisibleNodeKind;
  x: number;
  y: number;
  width: number;
  height: number;
  radius?: number;
  regionId: string | null;
  sourceRegionId?: string;
  isUserCreated?: boolean;
  displayMode?: RegionDisplayMode;
  faded?: boolean;
  originTransform?: AffineTransform;
  externalMeta?: ExternalConnectionMetadata;
}

export interface VisibleEdge {
  id: string;
  /** Semantic source/target in UnderlyingGraph (never mutated by collapse/hide). */
  originalSource: string;
  originalTarget: string;
  /** Currently rendered endpoints (redirected to proxy/placeholder if needed). */
  displaySource: string;
  displayTarget: string;
  label?: string;
  labelPos?: Point;
  waypoints: Point[];
  isRedirected: boolean;
  isUserCreated?: boolean;
  faded?: boolean;
  isExternalPlaceholder?: boolean;
  originTransform?: AffineTransform;
}

export interface VisibleRegion {
  id: string;
  label?: string;
  parentId: string | null;
  x: number;
  y: number;
  width: number;
  height: number;
  displayMode: RegionDisplayMode;
  faded?: boolean;
  originTransform?: AffineTransform;
}

export interface VisibleGraph {
  nodes: VisibleNode[];
  edges: VisibleEdge[];
  regions: VisibleRegion[];
}

export interface ProjectionContext {
  hierarchyDepth?: 1 | 2 | 3;
  modeOverrides?: Record<string, RegionDisplayMode>;
  focusRegionId?: string | null;
  showExternalConnections?: boolean;
}

/** Layout Engine options & result contracts (Member B). */
export type LayoutDirection = 'LR' | 'TB';

export interface LayoutOptions {
  direction?: LayoutDirection;
  layerSpacing?: number;
  nodeSpacing?: number;
  regionPadding?: number;
  enableCrossingReduction?: boolean;
  crossingSweepIterations?: number;
}

export interface LayoutResult {
  document: StateMachineDocument;
  stats?: {
    reversedEdgeIds: string[];
    dummyNodeCount: number;
    iterationsRun: number;
  };
}

/** Independent objective evaluation metrics (Member A). */
export interface LayoutMetrics {
  edgeCrossings: number;
  nodeOverlaps: number;
  totalEdgeLength: number;
  totalBends: number;
  boundingWidth: number;
  boundingHeight: number;
  boundingArea: number;
  aspectRatio: number;
}

export interface LayoutComparison {
  baseline: LayoutMetrics;
  optimized: LayoutMetrics;
  crossingReductionCount: number;
  crossingReductionPercent: number;
}
