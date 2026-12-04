# 島嶼紀事（Civilization Simulator）

瀏覽器中的島嶼生態與文明模擬器。居民會依資源、知識、家庭與聚落需求工作和移動；水文、植被、動物、農田、倉庫、遠征、土地與共同體也隨時間改變。玩家可在等角 2.5D 或俯視地圖觀察、切換速度、施放事件並存讀世界。預設地圖 128 × 96 格，初始 16 人。

## 啟動與操作

需要可執行 ES modules 的現代瀏覽器與 Node.js。於本目錄執行 `npm run dev`，開啟 `http://localhost:4173`。介面可暫停或加速、點選地塊查看資料、點選聚落查看人口和經濟、施放隕石／恐龍／瘟疫／野火／洪水／乾旱／風暴。世界 JSON 可續跑；事件紀錄 JSON 用於分析。

## 開發與批次模擬

```powershell
npm test
npm run simulate -- --seed=42 --months=120
npm run evaluate -- --seeds=1,7,42,91,1234 --months=120
```

`sim.js` 對外轉出 `World`、預設尺寸和物種規則。也可在程式中使用 `new World(seed, { width, height, preset })` 建立 32 × 24 至 384 × 288 格的世界；`preset` 可為 `island`、`archipelago`、`continent`、`forest`、`grassland`、`dry`、`cold`、`rich`、`scarce` 或 `random`。`stepDay()` 推進半日，`step()` 推進一個月。

## 文件

從 [`docs/README.md`](docs/README.md) 開始閱讀完整的架構、機制、時間、資料、存檔與驗證文件。數值及門檻的定義見 [`rules/README.md`](rules/README.md)。程式碼是最終權威來源，尤其是 [`World.js`](src/simulation/World.js) 的排程與各 [`systems/`](src/simulation/systems/) 的更新邏輯。

本專案的數值是遊戲模型單位，不應解讀為已校準的真實人口、生態或歷史預測。
