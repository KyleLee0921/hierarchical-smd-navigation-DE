# Hierarchical State Machine Navigation and Display — Groups D&E

Groups D&E Combined Task 2 extends the imported state machine editor with hierarchical navigation while following **Change the view, not the model**. It keeps the original behavioral graph and transition endpoints intact as a pure visibility projection controls what each editor window displays.

## Source and attribution

- Starting point: [ATOMIC-138 GROUP M repository](https://github.com/ATOMIC-138/AI-Dynamic-State-Machine-Diagrams---GROUP-M)
- D&E import commit: `64e8734c73a9e3fdc5bed9439ee1468bce18c18c`. The upstream GROUP M commit hash cannot be recovered from the flattened export in this repository.
- The original Sugiyama layout, metrics, parser boundary, editor, and authorship information are retained from the starting project. Groups D&E changes live in this new repository.
- No `LICENSE`/`NOTICE` file was present in the imported tree. No new license is asserted here; confirm the source repository's terms before redistributing outside the course project.

## Install and run

Requires Node.js 18+ and npm.

```bash
git clone https://github.com/KyleLee0921/hierarchical-smd-navigation-DE.git
cd hierarchical-smd-navigation-DE
npm ci
npm run dev
```

Vite prints the local URL (normally `http://localhost:5173`). Use the toolbar to load a preset or import a JSON graph. The three-level demonstration is `fixtures/hierarchical-navigation-3-level.json`; load it with **Import External JSON**.

## Navigation and editing

- **Collapse Submachine**: right-click a boundary, then choose Collapse. It becomes a thick-bordered, state-sized proxy. Boundary transitions are projected to the proxy; original source and target IDs remain stored.
- **Expand Submachine**: right-click the proxy and choose Expand. The saved internal geometry and transitions become visible again.
- **Fade Submachine**: right-click an expanded boundary and choose Fade. Contents and internal transitions become low contrast; the boundary is solid.
- **Hide Submachine Contents**: keeps the boundary geometry, hides internal diagram elements, and displays boundary endpoints for external transitions.
- **Show Submachine Normally**: restores the dotted boundary, contents, and geometry.
- **Expand Compactly**: available from a collapsed proxy. It scales existing nested diagram geometry into the proxy; **Expand Submachine** restores full-size display. Switching modes never runs layout.
- **Open in New Window**: opens the selected submachine in the same app with the same document identity. Each window keeps its own zoom, pan, hierarchy depth, focus, and external-connection setting. Browser `localStorage` shares the document snapshot; live concurrent editing/conflict resolution is not implemented.
- In a focused submachine window, **Show/Hide External Connections** toggles navigation placeholders. Placeholder metadata identifies the real outside state, transition, internal endpoint, direction, and containing submachine; placeholders are not behavioral states.
- **Mouse wheel** zooms continuously at the pointer, up to 4096× for deeply compacted views. **Ctrl + Plus / Ctrl + Minus** zoom at the canvas center when the canvas has focus.
- Drag a blank canvas area to pan. Drag a state to move it. Drag an edge label to move its presentation position. These operations use viewport and compact-transform coordinates.
- Focus the canvas and press **1**, **2**, or **3** to display the top-level view, one additional submachine level, or two additional levels. Toolbar buttons provide the same setting. These keys do not act while editing text or when the canvas is not focused.

Right-click menus are mode-specific: Expanded offers Collapse, Fade, Hide, and Open; Faded/Hidden offer Show Normally, Collapse, and Open; Collapsed offers Expand, Expand Compactly, and Open. Compact offers full Expand, Collapse, and Open so the compact state is reversible. Boundary right-click tolerance is six screen pixels and is converted to world coordinates at the current zoom; when boundaries overlap, the closest eligible boundary wins.

## Architecture and data contracts

The existing renderer and layout engine remain in use. New behavior is separated across these modules:

- `src/types/graph.ts`: shared document, presentation, visible projection, and view contracts.
- `src/model/graphModel.ts`: semantic-safe display mode updates, local layout snapshots, and editing operations.
- `src/model/visibleProjection.ts`: pure recursive visibility, endpoint redirection, compact coordinate transforms, focus, and external placeholders.
- `src/model/serialization.ts`: validated backwards-compatible schema 1.0 load/save and migration defaults for older documents.
- `src/editor/geometry.ts` and `useDiagramInteraction.ts`: zoom/pan, hit testing, canvas and keyboard interactions.
- `src/editor/windowSession.ts`: shared document key, per-window view key, focus URL, and persistence helpers.
- `src/editor/DiagramCanvas.tsx`, `src/App.tsx`, `src/ui/Toolbar.tsx`: rendering and menu/window integration.

`StateMachineDocument.nodes`, `edges`, and region parent links remain the behavioral graph. A `RegionNode` retains stable `id` and `submachineId`, `parentId`, original bounds, `displayMode`, and a versioned `localLayout`. `TransitionEdge.source` and `.target` remain the original endpoint IDs; `labelPosition` and waypoints are presentation geometry. `VisibleGraph` is derived and may contain collapsed or boundary proxies. External placeholders exist only in a focused window's projection.

`DiagramViewState` stores a window's viewport (`x`, `y`, `scale`), hierarchy depth, focused submachine, external connection visibility, and per-view display overrides. Save files keep the existing `schemaVersion: "1.0"` and add optional `presentation.version: 1` with independent views. An optional `presentation.activeViewId` identifies the exporting view so a fresh window restores the saved viewport, hierarchy depth, and display choices. Display overrides are window-local, while the behavioral document is shared. Older files without these additive fields load with defaults; saved geometry is not auto-laid out on load. Browser windows share the model using a document session key and store view settings separately.

Compact mode intentionally uses a reversible `compact` display mode rather than adding a second nested graph. Its menu provides full Expand and Collapse to restore a normal view. Existing dimensions/coordinates and transition semantics are never rewritten by projection, zoom, pan, or display-mode changes.

## Tests and checks

```bash
npm run typecheck
npm test
npm run build
npm run test:e2e
py scripts/run_checks.py
```

Model and integration tests run with Vitest. `e2e/navigation.spec.ts` contains four Playwright flows; run `npm run test:e2e` to exercise real browser interactions. On Windows the default browser channel is installed Microsoft Edge. Other systems default to Playwright Chromium (install it with `npx playwright install chromium` if necessary); `PLAYWRIGHT_CHANNEL` can select an installed channel. The test server uses port 4179 exclusively, so an unrelated Vite development server cannot be mistaken for the tested commit. `tests/model/hierarchicalDisplay.test.ts` covers multi-boundary transitions, mode reversibility, endpoint/model invariants, compact transforms, and depth levels. `tests/editor/windowSession.test.ts` covers shared document identity, separate views, submachine URL creation, and saved view contracts. `fixtures/hierarchical-navigation-3-level.json` is a three-level scenario with multiple incoming and outgoing transitions. See [`docs/acceptance-matrix.md`](docs/acceptance-matrix.md) for the requirement-to-test evidence record.

## Known limits and review items

- The user-provided Windows `py scripts/run_checks.py` log dated 2026-12-09 records a passing TypeScript check, 106/106 Vitest cases, a successful production build and 4/4 Playwright flows, including real multi-window navigation. All 28 mapped acceptance operations have passing automated evidence. Independent review and cross-group integration remain outstanding; the log does not identify a Git commit. See the acceptance matrix for evidence and limitations.
- Secondary windows use same-origin browser `localStorage` and receive document storage events. Concurrent edits can overwrite one another; conflict resolution and real-time collaboration are outside this task.
- External transition placeholders are a navigation aid, not executable states or a replacement for actual boundary ports.
- No Process Algebra parser, behavior semantics, complete editor rewrite, automatic beautification, hierarchy editing, or automatic movement of neighboring states was added.
- Transition routes redirected through proxies are display projections; path editing is disabled until the original endpoints are visible again.

## Existing project credit

The imported GROUP M project credited P01 Arthur with the graph model and metrics, P02 Bin with Sugiyama layout and routing, and P03 Itaer with the interactive editor. Those existing credits and the source history are preserved as part of the imported baseline; this D&E task adds to that work.
