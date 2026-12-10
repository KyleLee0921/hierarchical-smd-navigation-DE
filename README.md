# Hierarchical State Machine Navigation and Display — Groups D&E

Groups D&E Combined Task 2 extends the imported state machine editor with hierarchical navigation while following **Change the view, not the model**. It keeps the original behavioral graph and transition endpoints intact as a pure visibility projection controls what each editor window displays.

## Source and attribution

- Starting point: [ATOMIC-138 GROUP M repository](https://github.com/ATOMIC-138/AI-Dynamic-State-Machine-Diagrams---GROUP-M)
- D&E import commit: `64e8734c73a9e3fdc5bed9439ee1468bce18c18c`. The upstream GROUP M commit hash cannot be recovered from the flattened export in this repository.
- The original Sugiyama layout, metrics, parser boundary, editor, and authorship information are retained from the starting project. Groups D&E changes live in this new repository.
- No `LICENSE`/`NOTICE` file was present in the imported tree. No new license is asserted here; confirm the source repository's terms before redistributing outside the course project.
- D&E 的訂單範例來自 `acaeb68`，已收錄為 `fixtures/order-processing-3-level.json`，並支援匯入該分支的存檔。

## 快速開始

**直接開啟，不需安裝**　點選 [SMD-Editor.html](./SMD-Editor.html)，在 GitHub 的檔案頁按右上角的「Download raw file」下載，再雙擊下載的 HTML 檔，建議使用桌面版 Chrome。若下載整份 ZIP，請先解壓縮，再雙擊根目錄的同名檔案。

單檔版已內嵌程式、樣式和示範資料，可離線操作。請用「儲存 JSON」保留編輯結果。多視窗功能需要瀏覽器允許彈出式視窗和本機儲存。若瀏覽器限制本機檔案共享，請改用下方開發伺服器。

**從原始碼啟動**　在解壓後含有 `package.json` 的目錄執行。建議使用 Node.js 22 或 24 與 npm，完整測試需 Node.js 20 以上。

```sh
npm ci
npm run dev
```

開啟 Vite 顯示的網址。執行 `npm run build` 產生網站版，執行 `npm run build:offline` 另產生 `dist/SMD-Editor.html`。網站版請由 HTTP 伺服器提供。更新單檔版時，請將建置後的 `dist/SMD-Editor.html` 複製到專案根目錄，再用瀏覽器直接開啟驗證。

![三層訂單範例與階層導覽](docs/images/workspace.png)

## 課堂示範

1. 開啟預設的「訂單處理 · 三層示範」。圖中有 11 個狀態與 10 條轉移。`ProcessOrder` 包含 `Payment`，有三條外部輸入、三條外部輸出。
2. 在藍色虛線旁按右鍵，收合 `ProcessOrder`。檢查粗框與六條連線。拖動粗框，再展開，確認原來的位置和路徑仍在。
3. 分別試用淡化、隱藏、恢復正常顯示。收合後改選「緊湊展開」，將游標移到內部節點上滾動滾輪。按「符合畫面」返回全圖。
4. 點一下畫布後依序按 1、2、3。第 1 層看見收合的 `ProcessOrder`，第 2 層看見收合的 `Payment`，第 3 層顯示 `Authorize`、`Capture`。階層按鍵會重設本視窗的個別顯示模式，縮放比例維持不變。
5. 在 `ProcessOrder` 的右鍵選單開新視窗，再從新視窗開啟 `Payment`。切換外部連線，移動節點並比較主視窗。節點編輯會在放開滑鼠後同步，各視窗的平移、縮放、層級與顯示模式獨立。
6. 在子視窗「儲存 JSON」，回到主視窗「開啟存檔」。先還原匯出時的視圖，再由側欄選取其他已存視窗。另開文件會建立獨立工作階段。原視窗保留原文件。

完整操作與限制請見 [第 19 節驗收對照表](docs/acceptance-matrix.md)。預設示範檔 `fixtures/order-workspace.json` 含手動配置。其他六份範例使用原有遞迴排版。可在「身分驗證 · 巢狀導覽」及「訂單處理 · 自動排版」進一步檢查三層巢狀子機。

## Navigation and editing

- **Collapse Submachine**: right-click a boundary, then choose Collapse. It becomes a thick-bordered, state-sized proxy. Boundary transitions are projected to the proxy; original source and target IDs remain stored.
- **Expand Submachine**: right-click the proxy and choose Expand. The saved internal geometry and transitions become visible again.
- **Fade Submachine**: right-click an expanded boundary and choose Fade. Contents and internal transitions become low contrast; the boundary is solid.
- **Hide Submachine Contents**: keeps the boundary geometry, hides internal diagram elements, and displays boundary endpoints for external transitions.
- **Show Submachine Normally**: restores the dotted boundary, contents, and geometry.
- **Expand Compactly**: available from a collapsed proxy. It scales existing nested diagram geometry into the proxy; **Expand Submachine** restores full-size display. Switching modes never runs layout.
- **Open in New Window**: opens the selected submachine in the same app with the same document identity. Each window keeps its own zoom, pan, hierarchy depth, focus, and external-connection setting. Same-origin browser storage shares completed edits. Simultaneous changes may overwrite each other.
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

`DiagramViewState` stores a window's viewport (`x`, `y`, `scale`), hierarchy depth, focused submachine, external connection visibility, and per-view display overrides. Save files keep the existing `schemaVersion: "1.0"` and add optional `presentation.version: 1` with independent views. An optional `presentation.activeViewId` identifies the exporting view so a fresh window restores the saved viewport, hierarchy depth, and display choices. Display overrides are window-local, while the behavioral document is shared. Older files load with defaults. The alternate D&E schema 1.0 fields `navigation.windows`, `focusRegionId`, `modeOverrides`, `localLayout.edgeWaypoints` and `labelOffset` are normalized when opening a file. Exports use the main branch schema. Opening saved geometry does not run layout. Browser windows share the model using a document session key and store view settings separately.

Compact mode intentionally uses a reversible `compact` display mode rather than adding a second nested graph. Its menu provides full Expand and Collapse to restore a normal view. Existing dimensions/coordinates and transition semantics are never rewritten by projection, zoom, pan, or display-mode changes.

## 測試與驗證

```sh
npm run typecheck
npm test
npm run build
npm run test:e2e
```

若已安裝 Python 3.10 以上，也可以用 `python scripts/run_checks.py` 依序執行四項檢查。Windows 會優先選用已安裝的 Chrome，其次是 Edge。其他平台先執行 `npx playwright install chromium`。可用環境變數 `PLAYWRIGHT_CHANNEL` 指定瀏覽器，例如 PowerShell 的 `$env:PLAYWRIGHT_CHANNEL = 'chrome'`。測試程式在本機獨占連接埠 4187，並會在結束時關閉 Vite。

本機驗證紀錄、操作截圖、效能量測與範圍限制收錄於 [驗收對照表](docs/acceptance-matrix.md)。自動化測試結果不代表團隊已完成人工審核或正式發布。

## Existing project credit

The imported GROUP M project credited P01 Arthur with the graph model and metrics, P02 Bin with Sugiyama layout and routing, and P03 Itaer with the interactive editor. Those existing credits and the source history are preserved as part of the imported baseline; this D&E task adds to that work.
