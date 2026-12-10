# D&E 第 19 節驗收對照表

2026-12-10 在 Windows 上，以 `main` 的 `a4b1b92` 為基礎，依據附件第 19 節逐項核對。28 個操作由 8 條 Playwright 瀏覽器流程與模型、幾何、渲染、整合測試共同覆蓋。下表中的「通過」表示對應自動化檢查已通過。團隊人工審查與正式發布仍由專案成員決定。

## 示範與重現

- [依序操作六個步驟](../README.md#課堂示範)，或依 README 執行四個檢查指令。
- [完整三層畫面](images/workspace.png)、[右鍵選單](images/menu.png)、[六條跨界連線收合後](images/collapsed.png)、[Payment 獨立視窗](images/payment.png)。
- [原始執行結果摘要](verification.txt)。Node.js 24.24.0、Chrome 155、TypeScript、Vitest 和 Vite。Edge 在此環境內啟動即退出，無 Edge 驗收結果。
- `e2e/navigation.spec.ts` 含八個瀏覽器測試。`tests/model/hierarchicalDisplay.test.ts` 檢查投影、語意、淡化、巢狀視窗與幾何。`tests/editor/geometry.test.ts` 驗證邊界、命中及縮放。`tests/editor/windowSession.test.ts` 驗證視窗隔離、存檔與格式轉換。
- 額外情境涵蓋編輯完成後的跨視窗同步、另開文件、無儲存權限的 JSON 匯出、右下角選單鍵盤操作，以及雙層緊湊模式的折點座標。

## 28 項驗收操作

| # | Acceptance operation | Evidence status | Evidence |
| --- | --- | --- | --- |
| 1 | Right-click expanded boundary | 通過 | Browser mode menu flow |
| 2 | Click near dotted boundary | 通過 | Browser clicks 3 px inside boundary; nearest/tolerance geometry tests |
| 3 | Collapse submachine | 通過 | Browser 120×50 proxy and 3-unit border |
| 4 | Collapse with multiple incoming edges | 通過 | Browser checks three incoming projected endpoints; model invariants |
| 5 | Collapse with multiple outgoing edges | 通過 | Browser checks three outgoing projected endpoints; model invariants |
| 6 | Expand collapsed state | 通過 | Browser restores node, enclosure and edge path geometry |
| 7 | Expand after moving viewport | 通過 | Browser collapses, pans, expands and compares geometry |
| 8 | Fade expanded submachine | 通過 | Browser 0.24 opacity, solid boundary and unchanged bounds |
| 9 | Hide submachine contents | 通過 | Browser absence of internal nodes and identical boundary geometry |
| 10 | Restore normal display | 通過 | Browser restored dotted border, node geometry and endpoint identity |
| 11 | Compare hiding and collapsing | 通過 | Browser compares preserved expanded bounds and 120×50 proxy |
| 12 | Expand compactly | 通過 | Browser compact child drag, double compact waypoint insertion and deletion |
| 13 | Zoom into compact submachine | 通過 | Browser label grows above 12 screen px; SVG geometry unchanged |
| 14 | Zoom out | 通過 | Browser inverse wheel zoom and viewport scale; shared nested transform |
| 15 | Mouse wheel | 通過 | Browser pointer-centered wheel in/out; zoom anchor unit test |
| 16 | Ctrl+Plus / Ctrl+Minus | 通過 | Browser keyboard zoom in/out |
| 17 | Drag white background | 通過 | Browser blank canvas panning |
| 18 | Drag individual state | 通過 | Browser ordinary and compact state drag; transition label regression also passes |
| 19 | Press 1 | 通過 | Browser keyboard and toolbar depth checks |
| 20 | Press 2 | 通過 | Browser keyboard and toolbar depth checks |
| 21 | Press 3 | 通過 | Browser keyboard and toolbar depth checks |
| 22 | Change depth and zoom | 通過 | Browser confirms depth keys do not alter viewport scale |
| 23 | Open submachine in new window | 通過 | Session URL/focus tests and Playwright popup flow pass |
| 24 | Show external connections | 通過 | Projection and Playwright focused-window placeholder checks pass |
| 25 | Hide external connections | 通過 | Projection and Playwright toggle checks pass |
| 26 | Open nested submachine | 通過 | Nested popup renders Password, Local, internal paths and external targets at two depths |
| 27 | Close secondary window | 通過 | Playwright verifies child and main canvases remain visible after window closure |
| 28 | Save and reopen | 通過 | JSON download and import, focused export, refresh, saved-view switch and legacy migration |

## 第 20 節交付與實作位置

| 項目 | 實作 |
| --- | --- |
| 收合、展開、淡化、隱藏、緊湊與階層深度 | `src/model/visibleProjection.ts`、`src/ui/DisplayMenu.tsx` |
| 原有遞迴排版、幾何維護、視圖投影 | `src/layout/hierarchicalLayout.ts`、`src/model/graphModel.ts` |
| 平移、縮放、快捷鍵、命中及編輯 | `src/editor/useDiagramInteraction.ts`、`geometry.ts`、`DiagramCanvas.tsx` |
| 獨立視窗、外部連線與存檔 | `src/App.tsx`、`src/editor/windowSession.ts`、`src/model/serialization.ts` |
| 示範、工具列、階層切換、製作離線版 | `fixtures/`、`src/ui/`、`scripts/build-offline.mjs` |

## 效能量測

在同一台電腦以 Node.js 執行，使用 100 個同層子機，每個有 8 個節點與 7 條內部連線，所有子機均緊湊顯示。每個函式先暖機一次，再量測 5 次取中位數。兩版產生的局部佈局快照與投影後節點座標、尺寸均相同。

| 函式 | 原始 main | 本機改版 |
| --- | ---: | ---: |
| `captureLocalLayouts` | 207.54 ms | 0.61 ms |
| `projectVisibleGraph` | 32.92 ms | 1.18 ms |

模型快照改為沿實際祖先記錄資料，避免每個子機反覆搜尋所有連線的端點。投影逐層傳遞縮放與可見性，省去為每個緊湊子機重新掃描整張圖。此量測不含 SVG 繪製、瀏覽器儲存與排版時間，不能解讀為整個介面的加速比例。

## 限制

- 視窗間透過同來源瀏覽器儲存共享文件。請避免同時在多個視窗修改同一份圖形。最後完成的編輯可能覆蓋其他變更。
- 若瀏覽器限制彈出視窗、拒絕儲存或容量用盡，請使用同視窗階層導覽並定期匯出 JSON。瀏覽器對本機檔案的儲存限制可能不同，建議用 Vite 執行完整多視窗示範。
- 隱藏或收合後，改接的連線僅供檢視。請展開到原始端點後再修改折點。極密集的圖形可能有重疊，切換視圖不會自動調整周圍節點。
- 遵循第 17、18 節的範圍，沿用既有排版與編輯器，不新增程序代數解析器、執行語意、階層增刪或自動美化。
