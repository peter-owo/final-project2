# 島嶼紀事：專案文件

本文件以目前程式碼為準，說明瀏覽器中的文明與生態模擬器。模型使用遊戲單位，目標是讓資源、行為與群體變化可以觀察及重現；它不是史前社會或生態系的實測預測模型。

## 閱讀順序

| 文件 | 內容 |
| --- | --- |
| [ARCHITECTURE.md](ARCHITECTURE.md) | 程式分層、入口、系統責任、資料流和效能設計 |
| [MECHANICS.md](MECHANICS.md) | 地形、生態、人口、知識、生產、遠征、土地與政治機制 |
| [DATA_CONTRACTS.md](DATA_CONTRACTS.md) | 世界狀態、實體關聯、單位、權威資料與關鍵不變條件 |
| [TIME_MODEL.md](TIME_MODEL.md) | 半日、每日及每月更新的實際呼叫順序 |
| [PERSISTENCE.md](PERSISTENCE.md) | v10 存檔、舊版遷移與歷史輸出 |
| [VALIDATION.md](VALIDATION.md) | 測試與批次模擬方式、已驗證範圍、限制與待改善處 |
| [PHASE1_PROGRESS.md](PHASE1_PROGRESS.md) | 新開發指令 Phase 1 的實作與驗收進度 |

專案啟動方式見 [根目錄 README](../README.md)；所有可調參數由 [`rules/`](../rules/README.md) 說明。程式權威來源是 [`World.js`](../src/simulation/World.js)、[`systems/`](../src/simulation/systems/) 及 [`rules/`](../rules/)。

## 現行範圍

預設地圖 128 × 96 格，可透過 `new World(seed, { width, height, preset })` 選擇 32 × 24 到 384 × 288 格及不同環境預設；初始有 16 人、一個聚落與野生動物。世界可能逐漸產生農田、畜牧、遠征、新聚落、附屬關係和共同體間衝突，但每一項發展都有資源與狀態條件，並不保證在任意種子或觀察時間內發生。玩家可調速度、觀察地塊與聚落、施放災害、儲存及讀取世界。

模型中的「共同體」、「自治能力」、「承載量」與「生產效用」是程式根據現有資料算出的遊戲狀態或估計值。解讀歷史結果時應同時檢查種子、時間跨度、人口、糧食與事件紀錄。
