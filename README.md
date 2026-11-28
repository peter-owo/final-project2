# 島嶼紀事

一個以瀏覽器原生 Canvas 製作的文明與生態模擬器。玩家觀察島上的人類、鹿、野豬、狼，以及可能被放入島上的恐龍；可調整時間速度並投放天災。

## 遊玩

執行 `npm run dev`，然後開啟 `http://localhost:4173`。模組腳本需要 HTTP 伺服器，不能直接以 `file://` 開啟。網站也可直接部署到 GitHub Pages。畫面上的「儲存／讀取」使用完整世界存檔；「下載完整紀錄」只匯出歷史。

## 模擬規則

- 白天與夜晚交替；30 天算一個月。夜晚降溫，村民會回自己的住所，遠行隊可能露宿。村民可預約床位並實際搬遷。
- 人類有生命、飢餓與傷勢數值，會採集、狩獵、存糧、砍樹、種樹、採石、建屋及耕作。茅草屋、木屋、石屋各有材料、工日、床位、保暖和倉庫容量。
- 每格野果、茅草和石材都有存量；採集不保證有食物。草食動物取食植被，野豬也會消耗野果；狼與恐龍追獵，只有殺死獵物才會吃飽。村民會實際相遇、建立伴侶及家戶；生育需要近期接觸、食物與健康條件，子女保留父母 ID。
- 村民觀察草食動物後，可能消耗木材與茅草建造占地 3×3 格的木柵圈，帶穀物誘餌活捉鹿或野豬，再牽到圈內。村民會優先補足同種配偶，以跨日任務餵養、修理圍欄及屠宰多餘個體；肉品進倉時保留動物來源。幼獸在擁擠時仍留在母獸身旁，壓力會增加。動物有後天熟悉度、可遺傳的溫馴性與世代資料。
- 野火、洪水、隕石、瘟疫、乾旱、暴風雨和恐龍會改變環境或生物狀態。
- 村民可在附近觀察、花材料和時間實驗、互相教學，個別掌握火種、石器、種植與動物照護；沒有持有者時知識可失傳。動物照護實驗需要活的圈養動物與實際穀物。農田要播種、等待、照護與收割，也可能因乾旱而失敗。
- 島嶼紀錄保留所有事件與每月統計，可從網頁下載完整 JSON。

模擬核心在 `src/simulation/World.js`，系統分布於 `src/simulation/systems/`；畫面在 `src/ui/`。根目錄 `sim.js` 保留舊匯入路徑。規則使用可重現的種子亂數，存檔包含亂數狀態。

所有可調整的生命、飢餓、建築、樹木、天氣、行動與災害數值集中在 [`rules/`](rules/README.md)。該文件也說明晝夜與每月更新順序、消長公式，以及模型參考資料。

## 設計文件

- [ARCHITECTURE.md](docs/ARCHITECTURE.md)：目前程式邊界、資料流與長期擴充方向。
- [TIME_MODEL.md](docs/TIME_MODEL.md)：晝夜、月結算與執行順序。
- [ROADMAP.md](docs/ROADMAP.md)：`add.txt` 構想的實作狀態與下一步驗收條件。
- [VALIDATION.md](docs/VALIDATION.md)：不變條件、長期測試與模型限制。
- [PERSISTENCE.md](docs/PERSISTENCE.md)：版本化世界存檔。
- [DECISIONS.md](docs/DECISIONS.md)：平台與資料架構決策。
- [DATA_CONTRACTS.md](docs/DATA_CONTRACTS.md)：實體、單位與下一版命令事件契約。
- [REQUIREMENTS.md](docs/REQUIREMENTS.md)：`add.txt` 十項底層原則的實作對照。
- [CIVILIZATION_REVIEW.md](docs/CIVILIZATION_REVIEW.md)：這次文明停滯分析、實作、實測與未完成項目。
- [PHASE4_REVIEW.md](docs/PHASE4_REVIEW.md)：住宅、人口與畜牧階段的實測、回歸比較及未完成項目。
- [PHASE5_REVIEW.md](docs/PHASE5_REVIEW.md)：畜牧生產閉環、長期評估與 Phase 5 後續階段。

## 測試

`npm test`

批次評估：`npm run evaluate -- --seeds=1,7,42,91,1234 --months=120`。

無畫面模擬：`npm run simulate -- --seed=42 --months=120`。
