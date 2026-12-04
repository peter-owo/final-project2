# 規則參數索引

`rules/index.js` 集中轉出所有參數物件。系統程式從這裡讀取門檻、機率、成本與權重；參數本身不會自動執行機制。要理解實際更新順序與資源流，請配合 [時間模型](../docs/TIME_MODEL.md) 與 [模擬機制](../docs/MECHANICS.md) 閱讀。

| 檔案 | 主要參數 |
| --- | --- |
| `world.js` | 地圖預設尺寸、初始人口、地形與初始聚落資源 |
| `environment.js` | 天氣、氣候、植物、樹與玩家災害 |
| `hydrology.js` | 土壤蓄水、降雨、蒸發、逕流與水量帳本單位 |
| `vegetation.js` | 四類地塊植物的生長、種子與土壤養分 |
| `biology.js` | 共通口渴、飲水、體溫壓力與疲勞 |
| `life.js` | 人與動物生理、物種、掠食與繁殖 |
| `food.js` | 食物營養、品質、腐敗及倉庫起始量 |
| `actions.js` | 採集、狩獵、移動及一般工作 |
| `buildings.js` | 房屋材料、容量、耐久與日長 |
| `knowledge.js` | 觀察、研究、教學與作物 |
| `social.js` | 接觸、年齡、家戶與搬遷 |
| `husbandry.js` | 圍欄、捕捉、飼養、屠宰 |
| `defense.js` | 威脅、防禦工程與損害 |
| `frontier.js` | 遠征、補給、殖居與領地影響 |
| `development.js` | 糧食需求、工程與工作規劃 |
| `production.js` | 四種生產方式的效用權重與投資候選 |
| `land.js` | 地塊使用、開發、歸屬及衰退 |
| `civilization.js` | 人口、技能、殖居門檻、共同體與邊境 |
| `performance.js` | 尋路預算、歷史保留、模擬及渲染節流 |

## 使用原則

- 地圖格、食物量、營養、木材與石材都是遊戲單位，沒有固定現實換算。
- `WORLD.width`／`height` 預設為 128／96；`World` 建構式允許覆寫，但限制在 32 × 24 至 384 × 288。
- `DAY.daysPerMonth` 為 30；一年 12 個月；白天和夜晚各是一個 `stepDay()`。
- 修改某個成本或門檻時，應同時檢查實際消耗它的系統、存檔相容性，以及 [驗證文件](../docs/VALIDATION.md) 列出的多種子情境。
- 所有得分和機率都屬模型設定。`production.js` 的效用、`civilization.js` 的自治與承載估計是決策或觀察指標，不等於實測值。
