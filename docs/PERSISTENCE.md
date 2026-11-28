# 存檔格式

`src/simulation/persistence.js` 提供 `saveWorld(world)` 與 `loadWorld(snapshot)`。網頁的「儲存」下載 JSON，「讀取」選擇先前的 JSON。事件紀錄下載則只輸出歷史，不是可繼續遊玩的世界存檔。

```json
{
  "format": "island-chronicle-world",
  "version": 4,
  "state": {
    "seed": 42,
    "randomState": 123456789,
    "month": 0,
    "day": 0,
    "phase": "day",
    "cells": [],
    "people": [],
    "animals": [],
    "village": {},
    "logs": [],
    "monthlyRecords": []
  }
}
```

這裡的 `state` 示意省略了其他必要欄位；真正存檔會保留 `World` 的全部當前狀態，包括天氣、個人知識、實驗計畫、農田、人物關係、家戶、床位預約、持續任務、圍欄、圈養動物、食物批次、事件和 RNG 狀態。`extinct` 在存檔中是陣列，載入後還原成 `Set`。目前格式為 `version: 4`。

遷移順序：v1 先建立個人知識與農田，再補 v3 的社交狀態與 v4 畜牧狀態；v2 補社交與畜牧；v3 只補畜牧。舊檔不會虛構過去的父母、伴侶或圈養經歷。遷移後的動物視為野生，個人觀察次數從零開始。這些是明確的資訊損失，不能從舊檔推測還原。

載入時會先建立新世界，再覆寫完整狀態並執行 `validateWorld()`；成功後才替換網頁中的世界。測試在半日中途存檔，驗證載入後繼續會得到同一摘要與歷史。
