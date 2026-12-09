# Hierarchical State Machine Navigation & Display — Groups D&E (B143245018)

Extends the imported GROUP M State Machine Diagram Layout Editor with interactive hierarchical navigation, recursive compact visualization, multi-window inspection, and presentation persistence while strictly separating visual state from the underlying behavioral model.

## Quick Start

```bash
npm ci
npm run dev
```

Load **`order-processing-3-level.json`** (via **Load Preset** or **Import External JSON**) to explore a 3-level nested hierarchy (`ProcessOrder → Payment → Settlement`) with 3 incoming and 3 outgoing boundary transitions.

## Implemented Capabilities (Groups D&E Task 2)

1. **Boundary Hit Testing & Submachine Context Menus (`Submachine Display`)**
   - Left-click within 6 screen px of any dotted or solid submachine boundary to select/highlight the nearest eligible boundary.
   - Right-click within 6 screen px of a boundary (or on a collapsed/compact node) to open the mode-specific **Submachine Display** menu:
     - **Expanded**: `Collapse Submachine`, `Fade Submachine`, `Hide Submachine Contents`, `Open Submachine in New Window`
     - **Faded / Hidden**: `Show Submachine Normally`, `Collapse Submachine`, `Open Submachine in New Window`
     - **Collapsed**: `Expand Submachine`, `Expand Compactly`, `Open Submachine in New Window`
     - **Compact**: `Expand Submachine`, `Collapse Submachine`, `Open Submachine in New Window`
2. **Selective Visibility Modes (Semantic-Safe)**
   - **Collapse**: renders a normal state-sized (`120×50`) thick-bordered rounded rectangle with `⊕` indicator; all incoming/outgoing cross-boundary transitions remain represented while original endpoints, internal coordinates, and manual waypoints are preserved for exact restoration on **Expand**.
   - **Fade**: retains full expanded bounds with a solid border and renders internal content at low contrast (`opacity: 0.25`).
   - **Hide Contents**: retains full expanded bounds with a solid border, hides internal states/transitions, and anchors external edges to the boundary without deleting transitions.
3. **Recursive Rendering & Compact Expansion**
   - Stores relative `localLayout` coordinates per submachine without regenerating layout on zoom or mode switches.
   - **Expand Compactly** recursively scales internal diagrams (including compact-within-compact hierarchies) into the containing state box using composed affine transforms.
   - Sub-pixel unreadable labels (`< 0.8px` rendered height) are suppressed for efficiency and automatically reappear when zooming in.
4. **Smooth Continuous Zooming, Panning & Editing**
   - Mouse wheel zooms continuously toward the cursor (up to `4096×` so deeply compacted diagrams become readable).
   - `Ctrl + Plus / =` and `Ctrl + Minus / _` zoom the diagram viewport when the canvas is focused (without interfering with form inputs).
   - Dragging empty canvas pans smoothly; dragging states, collapsed proxies, waypoints, and transition labels works seamlessly across zoom levels and compact transforms.
5. **Independent Hierarchy Depth Controls (`1`, `2`, `3`)**
   - Focus the canvas and press `1`, `2`, or `3` (or click **Depth 1 / 2 / 3** in the toolbar) to control visible nesting depth independently of zoom and pan.
6. **Multi-Window Submachine Navigation & External Connections**
   - **Open Submachine in New Window** opens a focused editor window sharing the same underlying document via `localStorage` (`docId`) while maintaining independent zoom, pan, hierarchy depth, mode overrides, and external-connection toggle per window (`winId`).
   - Focused windows display non-behavioral peripheral placeholders (`From <External>` / `To <External>`) carrying original external state, transition, internal endpoint, direction, and submachine metadata, toggled via **Show External Connections ✓**.
7. **Display & Navigation State Persistence**
   - **Save JSON** exports `schemaVersion: "1.0"` with additive `displayMode`, `submachineId`, `localLayout`, `labelOffset`, and `navigation` window states. **Load Saved JSON** restores exact geometry and navigation state without re-running layout.

## Verification

```bash
npm run typecheck
npm test
npm run build
npm run test:e2e
py scripts/run_checks.py
```

## Known Limitations

- Multi-window synchronization uses same-origin `localStorage` storage events; real-time concurrent edit conflict resolution is outside assignment scope.
- Redirected cross-boundary edges cannot have waypoints edited while collapsed/hidden; expanding restores the original editable waypoints.
- Automatic layout beautification (moving neighboring states when expanding or closing gaps on collapse) is intentionally excluded per assignment section 17.
