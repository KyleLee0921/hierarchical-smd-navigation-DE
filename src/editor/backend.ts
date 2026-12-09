/**
 * Integration boundary connecting the Interactive Editor to the Graph Model,
 * Projection Engine, Metrics, and Sugiyama Layout Engine.
 */
import * as layout from '../layout';
import * as metrics from '../metrics';
import * as model from '../model';
import type {
  ExternalGraphInput,
  LayoutComparison,
  LayoutMetrics,
  LayoutOptions,
  LayoutResult,
  Point,
  ProjectionContext,
  RegionDisplayMode,
  StateMachineDocument,
  StateNode,
  TransitionEdge,
  VisibleGraph,
} from '../types/graph';

export interface Backend {
  // src/model
  importExternalGraph: (rawJson: string | ExternalGraphInput) => StateMachineDocument;
  exportDocument: (doc: StateMachineDocument) => string;
  loadSavedDocument: (rawJson: string | unknown) => StateMachineDocument;
  projectVisibleGraph: (doc: StateMachineDocument, context?: ProjectionContext) => VisibleGraph;
  moveNode: (doc: StateMachineDocument, nodeId: string, x: number, y: number) => StateMachineDocument;
  updateEdgeWaypoints: (doc: StateMachineDocument, edgeId: string, waypoints: Point[]) => StateMachineDocument;
  updateEdgeLabelPosition: (doc: StateMachineDocument, edgeId: string, position: Point) => StateMachineDocument;
  addNode: (doc: StateMachineDocument, node: Omit<StateNode, 'isUserCreated'>) => StateMachineDocument;
  addEdge: (doc: StateMachineDocument, edge: Omit<TransitionEdge, 'isUserCreated'>) => StateMachineDocument;
  toggleRegionCollapse: (doc: StateMachineDocument, regionId: string, collapsed?: boolean) => StateMachineDocument;
  setRegionDisplayMode: (doc: StateMachineDocument, regionId: string, mode: RegionDisplayMode) => StateMachineDocument;
  snapshotLocalLayouts: (doc: StateMachineDocument) => StateMachineDocument;
  // src/metrics
  evaluateLayout: (doc: StateMachineDocument) => LayoutMetrics;
  compareLayouts: (baselineDoc: StateMachineDocument, optimizedDoc: StateMachineDocument) => LayoutComparison;
  // src/layout
  computeLayout: (doc: StateMachineDocument, options?: LayoutOptions) => LayoutResult;
  computeBaselineLayout: (doc: StateMachineDocument, options?: LayoutOptions) => LayoutResult;
}

export const backend: Backend = {
  ...model,
  ...metrics,
  ...layout,
};
