# Assignment 19 acceptance matrix and 20 deliverables

Updated against the original `TaskHierarchicalStateMachineNavigationAndDisplay_DE.docx`, section 19 (28 rows), and the supplied project snapshot. This is an evidence record, not a claim of flawless behavior.

## Final validation on the target Windows repository

The user-provided `DE-test-results.txt` from 2026-12-09 records a successful `py scripts/run_checks.py` run: TypeScript passed, Vitest 12/12 files and 106/106 cases passed, Vite production build succeeded, and all four Playwright browser flows passed (11.5 s), including the real multi-window flow. This is a reported local run, not independent review or a guarantee of defect-free behavior. The log does not include a Git commit hash. The following earlier offline evidence is retained for provenance.

## Earlier validation performed for this update

- **TypeScript:** `tsc --noEmit` passed using the project's archived TypeScript package (all `src` and `tests`).
- **Unit/integration/static-render assertions:** 106/106 test cases passed using a temporary offline compatibility runner. It transpiled TypeScript with the supplied TypeScript compiler and executed the existing test callbacks with the supplied `@vitest/expect`/Chai matchers. This is not a formal `vitest run` result. Seven regression cases were added.
- **Browser interactions:** 3/3 Playwright test flows passed in real headless Chromium using a temporary offline bundle of the same application, with the Vite fixture glob expanded and `localStorage`/history mocked on a blank document. Pointer, keyboard, SVG, download, and file input behavior were real; browser navigation and storage origins were not. The flows include the previously failing transition-label drag, compact label readability, restored geometry after pan, and saving/loading into a fresh application page.
- **Environment limitation:** the uploaded `node_modules` contains Windows native Rollup/esbuild packages; Linux npm downloads were unavailable (DNS failure). The standard Vite/Vitest/Playwright suite could not be completed here. Normal browser navigation to localhost was blocked by the test environment. The actual same-origin multi-window flow therefore remains pending. Earlier test events and screenshots are not evidence for the revised source.
- **Required release gate:** on the real Windows repository, run `py scripts/run_checks.py` (typecheck, Vitest, Vite build, all four Playwright flows) and publish using groupctl only if the validation succeeds. Do not waive failed tests.

## Assignment 19: all 28 acceptance operations

`OFFLINE PASS` means the actual source passed the offline assertions and/or browser interactions described above. `PENDING E2E` was the earlier status before the Windows run. The subsequent Windows run passed the normal automated release gate. `PASS (automated)` below means the corresponding mapped tests passed in that run; independent manual review is still outstanding.

| # | Acceptance operation | Evidence status | Evidence |
| --- | --- | --- | --- |
| 1 | Right-click expanded boundary | PASS (automated) | Browser mode menu flow |
| 2 | Click near dotted boundary | PASS (automated) | Browser clicks 3 px inside boundary; nearest/tolerance geometry tests |
| 3 | Collapse submachine | PASS (automated) | Browser 120×50 proxy and 3-unit border |
| 4 | Collapse with multiple incoming edges | PASS (automated) | Browser checks three incoming projected endpoints; model invariants |
| 5 | Collapse with multiple outgoing edges | PASS (automated) | Browser checks three outgoing projected endpoints; model invariants |
| 6 | Expand collapsed state | PASS (automated) | Browser restores node, enclosure and edge path geometry |
| 7 | Expand after moving viewport | PASS (automated) | Browser collapses, pans, expands and compares geometry |
| 8 | Fade expanded submachine | PASS (automated) | Browser 0.24 opacity, solid boundary and unchanged bounds |
| 9 | Hide submachine contents | PASS (automated) | Browser absence of internal nodes and identical boundary geometry |
| 10 | Restore normal display | PASS (automated) | Browser restored dotted border, node geometry and endpoint identity |
| 11 | Compare hiding and collapsing | PASS (automated) | Browser compares preserved expanded bounds and 120×50 proxy |
| 12 | Expand compactly | PASS (automated) | Browser compact child visibility and drag; nested projection/render tests |
| 13 | Zoom into compact submachine | PASS (automated) | Browser label grows above 12 screen px; SVG geometry unchanged |
| 14 | Zoom out | PASS (automated) | Browser inverse wheel zoom and viewport scale; shared nested transform |
| 15 | Mouse wheel | PASS (automated) | Browser pointer-centered wheel in/out; zoom anchor unit test |
| 16 | Ctrl+Plus / Ctrl+Minus | PASS (automated) | Browser keyboard zoom in/out |
| 17 | Drag white background | PASS (automated) | Browser blank canvas panning |
| 18 | Drag individual state | PASS (automated) | Browser ordinary and compact state drag; transition label regression also passes |
| 19 | Press 1 | PASS (automated) | Browser keyboard and toolbar depth checks |
| 20 | Press 2 | PASS (automated) | Browser keyboard and toolbar depth checks |
| 21 | Press 3 | PASS (automated) | Browser keyboard and toolbar depth checks |
| 22 | Change depth and zoom | PASS (automated) | Browser confirms depth keys do not alter viewport scale |
| 23 | Open submachine in new window | PASS (automated) | Session URL/focus tests and Playwright popup flow pass |
| 24 | Show external connections | PASS (automated) | Projection and Playwright focused-window placeholder checks pass |
| 25 | Hide external connections | PASS (automated) | Projection and Playwright toggle checks pass |
| 26 | Open nested submachine | PASS (automated) | Session helpers and Playwright nested popup pass |
| 27 | Close secondary window | PASS (automated) | Playwright verifies child and main canvases remain visible after window closure |
| 28 | Save and reopen | PASS (automated) | Browser JSON download, file input and fresh page restore; view/layout serialization assertions |

**Summary:** All 28 acceptance rows have mapped passing automated evidence after the Windows run (28/28); no known automated acceptance failure remains. Independent teammate review, manual quality assessment and cross-group integration are not established by this log. The required three-level demonstration (`fixtures/hierarchical-navigation-3-level.json`) includes three incoming and three outgoing edges to Authentication. Original transition endpoints, node IDs and parent links are checked separately from display geometry.

## Assignment 20 deliverables

| Deliverable | Status | Evidence / remaining work |
| --- | --- | --- |
| Working browser implementation integrated with existing editor | Implemented | Vite build and four Playwright flows passed |
| Collapse and expand | Implemented, automated checks passed | Modes, proxy endpoints, restore and geometry checks |
| Faded and hidden modes | Implemented, automated checks passed | Projection and browser comparison |
| Compact recursive expansion | Implemented, automated checks passed | Nested compact bounds tests and actual zoom/readability |
| Recursive nested rendering | Implemented, automated checks passed | Recursive projection, scaled styles and three-level fixture |
| Mouse pan and zoom | Implemented, automated checks passed | Browser wheel, pan and anchor assertions |
| Keyboard zoom | Implemented, automated checks passed | Browser keyboard gestures |
| Hierarchy depth keys 1/2/3 | Implemented, automated checks passed | Browser and projection tests |
| Submachine in a separate browser window | Implemented, automated checks passed | Shared document identity, popup URL and independent view settings |
| Optional external connections | Implemented, automated checks passed | Projection/identity tests; Playwright popup toggle passed |
| Persist display state/local geometry | Implemented, automated checks passed | JSON round-trip, active view and fresh-page load |
| Acceptance demo and limitations | Provided | Three-level fixture, four Playwright flows, this evidence record and README |

## Review notes and compatible interface changes

- SVG edge paths retain `data-edge-id`. Draggable labels now have a separate `data-edge-label-id` layer above all edge hit paths. New data attributes expose original/projected endpoints and peripheral identities. This prevents a transparent later edge from stealing label drags and prevents a compact background from obscuring its internal edges.
- Display mode overrides are window-local, not mutations of the shared behavioral document. Explicit depth commands replace local manual modes. A region proxy can be dragged when produced by a depth override without changing its saved expanded bounds.
- Recursive compact padding, edge strokes, fonts, loop bends and hidden boundary proxies respect projected scale. The zoom limit is 4096 to make deeply compacted labels inspectable; view validators share the same limit.
- An optional `presentation.activeViewId` stores the exporting window's settings for fresh-session file loads; schema 1.0 and presentation version 1 remain compatible. Older files fall back to their stored views or default presentation.
- Standard Playwright uses a dedicated strict test port (4179) and never reuses a development server from another checkout. Windows defaults to installed Edge; other systems use installed Playwright Chromium unless `PLAYWRIGHT_CHANNEL` is specified.
- No new PA semantics, parser, layout algorithm or renderer replacement. Dense diagram overlaps and concurrent edit conflict resolution remain out of scope. Formal cross-group integration and independent review are still outstanding.
