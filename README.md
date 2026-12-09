# State Machine Diagram Layout Editor — Group M

一套以 **TypeScript + React + 原生 SVG** 實作的 **狀態機圖智慧自動排版與互動式編輯系統**。系統採用 `Underlying Graph` 與 `Visible Graph` 分離架構，結合 Sugiyama 分層排版、A* 網格繞障、巢狀區域收合／展開、JSON 原樣存讀還原與即時量化指標對比面板。

---

## 核心功能

- **智慧自動排版（Sugiyama 分層引擎）**：自動處理有向循環與回頭邊（Cycle Removal）、長邊虛擬節點插入、Barycenter + 相鄰交換交叉最佳化（Crossing Reduction）、A* 網格繞障與平行／回頭邊分道，並支援由下而上的巢狀區域（Nested Regions）遞迴排版與路由後防退步保護。
- **互動式圖形編輯與階層區域**：
  - 節點自由拖曳（不觸發全圖重排；拖曳區域內節點會自動撐開外層區域框）。
  - 連線轉折點（Waypoints）手動新增、拖曳與刪除，且不改變原始語意起訖點。
  - 支援在畫布新增狀態節點、建立新 Transition 連線（包含自環 Self-loop）。
  - 階層區域以虛線框顯示，支援右鍵 **Collapse / Expand**：收合為 `⊕` 圓形節點且**完全不移動外部節點**、跨邊界連線自動重定向；展開時完整還原原本的內部座標與手動轉折點。
- **儲存與不重排還原（Save / Load）**：匯出完整 `state-machine-layout.json`（含結構、節點座標、尺寸、手動轉折點、區域階層與收合狀態、使用者新增元素）；重新載入時**直接原樣還原，不會自動重新排版**（若誤從外部匯入按鈕開啟本工具存檔，系統也會自動辨識並原樣還原）。
- **即時量化指標面板（Metrics Panel）**：即時顯示目前圖形的邊交叉數、節點重疊數、總邊長與轉折點數，並在自動排版時呈現 `Baseline vs. Sugiyama Optimized` 的改善對比數據。

---

## 環境需求與快速開始

### 環境需求
- Node.js 18+（建議 Node 20 LTS 以上）
- npm

### 安裝與啟動

```bash
# 1. 複製儲存庫
git clone https://github.com/ATOMIC-138/AI-Dynamic-State-Machine-Diagrams---GROUP-M.git
cd AI-Dynamic-State-Machine-Diagrams---GROUP-M

# 2. 安裝相依套件
npm install

# 3. 啟動本機開發伺服器（預設 http://localhost:5173）
npm run dev
```

### 常用指令

| 指令 | 說明 |
| :--- | :--- |
| `npm run dev` | 啟動 Vite 開發伺服器並開啟互動編輯器 |
| `npm run typecheck` | 執行 TypeScript 型別檢查（`tsc --noEmit`） |
| `npm test` | 執行全部 Vitest 單元與整合測試（84 項測試） |
| `npm run test:watch` | 以監看模式執行測試 |
| `npm run build` | 執行型別檢查並建置正式環境靜態檔案至 `dist/` |

---

## 使用教學

### 1. 工具列操作

| 按鈕／控制項 | 功能說明 |
| :--- | :--- |
| **範例下拉選單 + `Load Preset`** | 載入 `fixtures/` 內建的四組示範狀態機圖並執行自動排版 |
| **`Import External JSON`** | 匯入外部系統產生的狀態機 JSON 並自動計算初始排版（若匯入本工具儲存檔則會自動原樣還原） |
| **`Save JSON`** | 將目前整張圖的結構、座標、轉折點與區域收合狀態下載為 `state-machine-layout.json` |
| **`Load Saved JSON`** | 讀取先前儲存的 JSON 檔案並**原樣還原**，不觸發自動重排 |
| **`Auto Layout / Reset Layout`** | 手動對目前圖形重新執行 Sugiyama 智慧自動排版並更新 Baseline 對比數據 |
| **`新增狀態節點`** | 進入新增狀態模式，點擊畫布空白處放置新狀態節點（按 `Esc` 取消） |
| **`建立 Transition`** | 進入建立連線模式，依序點擊來源與目標節點；連點同一節點可建立自環（按 `Esc` 取消） |
| **`符合畫面`** | 自動縮放與平移視角，讓所有節點、區域與轉折點完整顯示於畫面中央 |

### 2. 畫布滑鼠與鍵盤操作

| 操作目標 | 操作方式 | 效果 |
| :--- | :--- | :--- |
| **畫布空白處** | 左鍵拖曳 | 平移整個視角（Pan） |
| **畫布任意處** | 滾輪捲動 | 以游標位置為中心縮放畫布（Zoom） |
| **狀態節點／收合圓** | 左鍵拖曳 | 自由移動位置，其他節點不動；若在展開區域內會自動擴張外層區域框 |
| **Transition 連線** | 左鍵單擊 | 選取連線並顯示可拖曳的轉折點控制圓點 |
| **Transition 連線** | 左鍵雙擊 | 在最接近點擊位置的線段上新增一個轉折點 |
| **轉折點控制圓點** | 左鍵拖曳 | 手動調整連線路徑 |
| **轉折點控制圓點** | 右鍵點擊，或選取後按 `Delete` / `Backspace` | 刪除該轉折點 |
| **展開中的虛線區域** | 右鍵點擊區域邊框或標籤 | 開啟選單並選擇 **`Collapse Region`** 將區域收合為 `⊕` 圓形節點 |
| **收合後的 `⊕` 圓形節點** | 右鍵點擊 | 開啟選單並選擇 **`Expand Region`** 展開並還原原本的內部排版 |
| **任意模式** | 按 `Esc` | 取消目前的新增模式或選取狀態 |

> **小提示**：
> - 將滑鼠懸停在狀態節點或連線上，可透過 tooltip 檢視節點座標或 Transition 來源／目標與標籤。
> - 收合狀態下被重定向至 `⊕` 圓形節點的跨邊界連線暫不允許手動編輯轉折點或建立新連線，展開區域後即可正常編輯並還原原始路徑。

### 3. 右側數據面板（Metrics Panel）

- **目前圖形**：即時統計目前畫布上的「邊交叉數」、「節點重疊數」、「總邊長」與「轉折點數」（拖曳大型圖節點期間會暫緩重算以維持流暢度，放開滑鼠後立即更新）。
- **Baseline vs. Sugiyama Optimized**：顯示載入外部圖或按下 `Auto Layout` 當下，未最佳化基準排版與 Sugiyama 最佳化排版的量化對比與交叉減少百分比。

---

## JSON 資料格式

### 外部匯入格式（`ExternalGraphInput`）

給 `Import External JSON` 使用，只需提供節點、連線與選填的巢狀區域階層，不需預先提供座標：

```json
{
  "nodes": [
    { "id": "boot", "label": "Boot" },
    { "id": "auth_check", "label": "AuthCheck" },
    { "id": "mfa", "label": "MFA" },
    { "id": "done", "label": "Done" }
  ],
  "edges": [
    { "id": "e1", "source": "boot", "target": "auth_check", "label": "login" },
    { "id": "e2", "source": "auth_check", "target": "mfa", "label": "challenge" },
    { "id": "e3", "source": "mfa", "target": "done", "label": "pass" }
  ],
  "regions": [
    {
      "id": "r_auth",
      "label": "Authentication",
      "parent": null,
      "children": ["auth_check", "mfa"]
    }
  ],
  "metadata": {
    "name": "Auth Flow Example"
  }
}
```

- 區域階層支援透過 `regions[].children` 或節點／子區域的 `regionId` / `parentId` 指定。
- 匯入時會自動檢查重複 ID、節點與區域 ID 碰撞、未知子項目與循環區域階層。

### 儲存檔格式（`StateMachineDocument`）

透過 `Save JSON` 匯出的檔案包含 `"schemaVersion": "1.0"` 與 `"layoutApplied": true`，完整保存 `nodes`（含 `x, y, width, height, regionId`）、`edges`（含 `waypoints`）、`regions`（含 `x, y, width, height, collapsed, collapsedPosition, collapsedRadius`）與 `metadata`。重新載入時系統看到 `layoutApplied: true` 即直接還原，不執行自動排版。

---

## 內建示範範例與驗證數據

`fixtures/` 內建四組測試圖，載入後可直接在右側面板觀察量化改善成效：

| 範例檔案 | 測試情境 | Baseline → Optimized 邊交叉數 | 節點重疊數 |
| :--- | :--- | :---: | :---: |
| `linear-branch.json` | 線性與分支流程 | `0 → 0` | `0` |
| `cycles-feedback.json` | 循環與回頭邊 | `8 → 3`（減少 **62.5%**） | `0` |
| `high-crossing.json` | 高交叉密集分層圖 | `31 → 1`（減少 **96.8%**） | `0` |
| `nested-regions.json` | 多層巢狀區域與跨區連線 | `4 → 2`（減少 **50.0%**） | `0` |

---

## 專案架構

```text
.
├── fixtures/                  # 4 組內建範例與基準測試圖集
├── src/
│   ├── types/graph.ts         # 共用 Graph / Layout / Metrics / Serialization 型別契約
│   ├── model/                 # Graph CRUD、Underlying→Visible 純函式投影、JSON 存讀驗證
│   ├── layout/                # Cycle Removal、Sugiyama 分層、巢狀遞迴排版、A* 繞障路由
│   ├── metrics/metrics.ts     # 獨立客觀指標評估器（交叉、重疊、邊長、彎折、AABB 預篩）
│   ├── editor/                # 原生 SVG 畫布、互動狀態機、幾何計算、讀檔競態保護
│   ├── ui/                    # Toolbar 工具列與 MetricsPanel 量化對比面板
│   └── App.tsx                # 應用程式主入口
└── tests/                     # Model、Layout、Metrics、Editor 與端對端整合測試（84 項）
```

---

## 團隊分工與系統邊界

### 團隊分工（Group M）
- **P01 Arthur**：資料模型（`src/types/`, `src/model/`）、獨立指標評估（`src/metrics/`）、測試圖集（`fixtures/`）與整合驗證
- **P02 Bin**：自動排版與路由引擎（`src/layout/`）
- **P03 Itaer**：互動式 SVG 編輯器與介面（`src/editor/`, `src/ui/`, `src/App.tsx`）

### 系統邊界與已知限制
- 本系統專注於狀態機圖的自動排版、互動編輯、階層收合與存讀還原，不包含 Process Algebra 解析、執行語意或裝飾性 UML 標籤美術排版（連線標籤透過 hover tooltip 檢視）。
- 目前編輯器支援新增狀態節點、新增連線與刪除轉折點，不提供刪除既有節點或連線的操作。
- 收合區域圓形代理節點採用固定半徑 `36px`，較長的區域名稱會略為超出圓框。
- 對極大型圖表（如 200 節點）使用「符合畫面」縮放至低於 20% 後，若再使用滑鼠滾輪縮放會受 20% 滾輪下限限制，重新點擊「符合畫面」即可恢復全圖比例。
