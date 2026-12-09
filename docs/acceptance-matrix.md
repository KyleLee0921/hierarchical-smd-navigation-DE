# Assignment 19 acceptance matrix and 20 deliverables

Evidence below distinguishes model/projection tests from real browser interaction. The repository currently has Vitest but no Playwright/WebDriver installation or browser-control tool, so UI-only rows are explicitly `NOT TESTED`; static SVG markup is not treated as proof of browser behavior.

## Acceptance tests

| Assignment 19 test | Status | Implementation / evidence |
| --- | --- | --- |
| Right-click expanded boundary shows mode menu | NOT TESTED | `src/App.tsx` menu actions; browser right-click flow not run |
| Click near dotted boundary selects closest boundary within small tolerance | PASS (geometry) | `src/editor/geometry.ts::nearestRegionBoundary`; `tests/editor/geometry.test.ts` closest/tolerance case; zoom-scaled tolerance in `useDiagramInteraction.ts` |
| Collapse makes a normal-size thick-bordered state | PASS (model/render) | `visibleProjection.ts::proxyNode`; `DiagramCanvas.tsx`; `tests/model/hierarchicalDisplay.test.ts`; `tests/editor/rendering.test.tsx` |
| Multiple incoming edges connect to collapsed state | PASS (model) | `tests/model/hierarchicalDisplay.test.ts` four incoming/outgoing redirects with unchanged original endpoints |
| Multiple outgoing edges remain represented | PASS (model) | Same multi-boundary test; projected edge count and original IDs/endpoints checked |
| Expand restores internal states and geometry | PASS (model) | `tests/model/model.test.ts` collapse/expand geometry and `hierarchicalDisplay.test.ts` restore |
| Expand after moving viewport | PARTIAL | projection is independent of viewport (`tests/editor/geometry.test.ts` zoom anchoring); pointer workflow not browser-tested |
| Fade lowers content contrast and uses solid boundary | PASS (projection) | `tests/model/hierarchicalDisplay.test.ts`; renderer classes in `DiagramCanvas.tsx` |
| Hide removes contents and retains boundary size | PASS (projection) | `tests/model/hierarchicalDisplay.test.ts` checks hidden state and preserved bounds |
| Restore returns dotted boundary and contents | PASS (projection) | mode restoration assertions in `tests/model/hierarchicalDisplay.test.ts`; SVG boundary rendering in `DiagramCanvas.tsx` |
| Compare hide and collapse sizes | PASS (model) | hidden region retains source bounds; collapse proxy is 120×50 in `hierarchicalDisplay.test.ts` |
| Compact expansion scales internal diagram into state | PASS (projection) | `projectCompactContents`; `hierarchicalDisplay.test.ts` checks transformed nodes/edges and model immutability |
| Zoom into compact contents without relayout | PARTIAL | compact transform and zoom anchor are pure tested; browser legibility not verified |
| Zoom out consistently across hierarchy | PARTIAL | shared SVG viewport transform and `zoomAt` are unit-tested; browser visual review pending |
| Mouse-wheel smooth zoom | NOT TESTED | wheel listener implementation in `useDiagramInteraction.ts`; requires browser interaction |
| Ctrl+Plus / Ctrl+Minus | NOT TESTED | keyboard handler implementation in `useDiagramInteraction.ts`; requires browser interaction |
| Drag blank background pans | NOT TESTED | pan state implementation in `useDiagramInteraction.ts`; requires browser interaction |
| Drag state preserves existing behavior | PARTIAL | model drag and prior editor regression tests pass; pointer gesture not browser-tested |
| Press 1 shows top-level hierarchy | PARTIAL | depth projection test in `hierarchicalDisplay.test.ts`; keyboard dispatch not browser-tested |
| Press 2 shows one additional level | PARTIAL | depth projection test in `hierarchicalDisplay.test.ts`; keyboard dispatch not browser-tested |
| Press 3 shows two additional levels | PARTIAL | depth projection test in `hierarchicalDisplay.test.ts`; keyboard dispatch not browser-tested |
| Depth and zoom controls work independently | PASS (state/model) | view depth and viewport are independent fields; geometry tests assert zoom does not affect model/layout; browser interaction pending |
| Open submachine in a new window | PARTIAL | URL/session helpers tested in `tests/editor/windowSession.test.ts`; browser popup/focus behavior not tested |
| Show external connections with abstract outside nodes | PASS (projection) | `hierarchicalDisplay.test.ts` checks one placeholder per real crossing transition and identity metadata |
| Hide external connections without behavior change | PASS (projection) | same test checks placeholders/peripheral edges disappear while original transitions remain |
| Open nested submachine | PARTIAL | focused-submachine URL helper accepts region IDs; multi-window browser flow not tested |
| Close secondary window leaves main unaffected | NOT TESTED | requires two real browser windows |
| Save and reopen restores display choices/layouts | PASS (serialization) | `tests/model/hierarchicalDisplay.test.ts` and `tests/editor/windowSession.test.ts`; real file-picker workflow not tested |
| Test a three-level hierarchy and multi-edge submachine | PASS (fixture/model) | `fixtures/hierarchical-navigation-3-level.json`; `tests/integration/endToEnd.test.ts` exercises depth 1/2/3, manual deeper expansion, and semantic graph invariants; `tests/model/hierarchicalDisplay.test.ts` covers multiple boundary edges |

## Assignment 20 deliverables

| Deliverable | Status | Evidence / remaining work |
| --- | --- | --- |
| Working browser implementation integrated with existing editor | PARTIAL | App, SVG renderer, context actions, viewport and session integration are implemented; manual browser acceptance remains |
| Collapse and expand | PASS (model) | Projection, endpoint preservation, original geometry, and rendering tests |
| Faded and hidden modes | PASS (model) | Display projection and restoration tests |
| Compact recursive expansion | PARTIAL | Recursive coordinate projection is implemented/tested; deep browser visual/clip review remains |
| Recursive nested rendering | PASS (projection) | Existing renderer consumes recursively projected visible graph; 3-level fixture and depth tests |
| Mouse pan and zoom | PARTIAL | Geometry and pan/zoom event logic implemented; browser gesture verification remains |
| Keyboard zoom | PARTIAL | Handler implemented; browser shortcut verification remains |
| Hierarchy depth keys 1/2/3 | PARTIAL | Projection verified; browser shortcut verification remains |
| Submachine in a separate browser window | PARTIAL | Shared document identity and per-window settings implemented; real popup test remains |
| Optional external connections | PASS (projection) | Per-edge placeholders and toggle behavior verified by tests |
| Persist hierarchy display state/local geometry | PASS (serialization) | Versioned local-layout snapshots and presentation round-trip tests |
| Acceptance demonstration and limitations | PARTIAL | Three-level fixture and this matrix provided; browser recording/manual evidence remains |
