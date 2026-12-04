# 架構與資料流

## 入口與分層

`index.html`、`style.css` 與 `src/ui/` 組成瀏覽器介面；`src/ui/app.js` 建立世界並處理動畫、點擊、速度、事件、存讀檔。`src/ui/isometric.js` 繪製預設等角 2.5D 地圖，`src/ui/render.js` 繪製俯視地圖及族群曲線；`observer-ui.js` 和 `settlement-snapshot.js` 產生聚落觀察面板。`sim.js` 僅轉出 `World` 等公開項目。`server.js` 是僅供本機使用的靜態伺服器，預設監聽 127.0.0.1:4173；網頁需透過 HTTP 載入 ES modules。

`src/simulation/World.js` 建立並持有世界狀態、種子亂數及時間排程。`src/simulation/systems/` 各模組輸出方法集合，啟動時以描述子掛到 `World.prototype`，並檢查重複方法名稱。這是共享狀態的模組化物件設計；各系統會直接改動世界與實體，沒有獨立的 ECS 或交易佇列。`rules/` 提供常數、門檻與權重，由 `rules/index.js` 統一轉出。

`src/simulation/persistence.js` 將世界狀態序列化、遷移及載入；`validate.js` 檢查結構與關聯。`scripts/simulate.mjs` 與 `scripts/evaluate.mjs` 不依賴 DOM，和瀏覽器共用同一個 `World`。`test/` 以 Node 內建測試執行器檢查系統行為。

```mermaid
flowchart LR
  A["瀏覽器 app.js"] --> W["World：狀態與排程"]
  B["CLI / 測試"] --> W
  R["rules：數值與門檻"] --> W
  W --> S["systems：直接更新世界"]
  S --> W
  W --> V["validate / persistence"]
  W --> U["render / observer UI"]
```

## 系統責任

| 系統 | 責任 |
| --- | --- |
| `geography`、`spatial`、`performance` | 種子地圖、局部流域、尋路和移動、附近實體索引、量測耗時 |
| `hydrology`、`vegetation`、`biology`、`fire` | 每日水量、土壤養分與地塊植物、共通生理、野火 |
| `environment`、`ecology` | 月度天氣、樹木、災害、動物代謝與繁殖 |
| `people`、`social` | 人口生理、日夜活動、居住、接觸、伴侶、家戶、生育 |
| `work`、`storage`、`settlement` | 採集與建造、批次食物和倉庫、住宅及聚落維護 |
| `knowledge`、`agriculture`、`husbandry`、`defense` | 個人觀察與實驗、作物、圈養、威脅記憶及防禦 |
| `production`、`development` | 生產方式評分、糧食缺口、投資項目與工作分配 |
| `frontier`、`land` | 遠征、補給與殖居、領地影響、地塊使用及土地狀態 |
| `civilization` | 技能、人口統計、共同體、邊境關係、衝突、資產及聚落合併 |
| `chronicle` | 事件、快照、月／年／十年紀錄與摘要 |

系統不是完全隔離的：例如生產規劃會呼叫知識、畜牧及地圖查詢；人口更新會動用工作、倉庫與社交方法。更改方法時需檢查 `World.advanceTick()`、`World.advanceMonth()` 的呼叫順序。

## 多聚落狀態

`world.settlements` 是聚落清單；`world.village` 是指向初始聚落的別名，也作為舊方法的「當前聚落」參照。`withSettlement(place, fn)` 暫時切換此參照，完成後用 `finally` 恢復。個人以 `settlementId` 指向所屬聚落，資源、房屋、農田、圍欄和倉庫都存於各聚落。`world.polities` 記錄共同體及其聚落；`world.territory` 以座標記錄各聚落的影響值。UI 的全域摘要會合計聚落，特定聚落面板則呈現當地資料。

## 效能與觀察資料

地圖以 16 格區塊建立部分空間索引；尋路有每 tick 搜尋與展開預算、快取及不可達冷卻。Canvas 有地形與覆蓋層快取，模擬批次有時間及 tick 上限。完整事件只保留近期細節，重要事件另存，其他舊事件按年與類別彙總；月資料逐步降採樣到年、十年桶。這些機制限制記憶體增長，但大型世界、長期高人口與多聚落的效能仍須實測。
