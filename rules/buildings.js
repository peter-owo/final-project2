// Costs are paid when construction begins. One worker contributes one work unit per day.
export const BUILDINGS = {
  camp: { name: '臨時營地', materials: { thatch: 3, wood: 2, stone: 0 }, work: 3, workers: 3, residents: 4, storage: 10, warmth: 2, health: 40, wear: 0.2 },
  thatch: { name: '茅草屋', materials: { thatch: 24, wood: 4, stone: 0 }, work: 24, workers: 1, residents: 6, storage: 12, warmth: 7, health: 65, wear: 0.08 },
  wood: { name: '木屋', materials: { thatch: 4, wood: 24, stone: 0 }, work: 48, workers: 2, residents: 10, storage: 24, warmth: 11, health: 110, wear: 0.05 },
  stone: { name: '石屋', materials: { thatch: 2, wood: 10, stone: 32 }, work: 90, workers: 3, residents: 16, storage: 40, warmth: 16, health: 180, wear: 0.025 },
  granary: { name: '穀倉', materials: { thatch: 12, wood: 16, stone: 0 }, work: 36, workers: 3, residents: 0, storage: 80, warmth: 0, health: 90, wear: 0.06 }
};

export const DAY = {
  daysPerMonth: 30,
  dayTravel: 3,
  nightTravel: 2,
  nightTemperatureDrop: 9,
  outdoorColdDamage: 0.14,
  outdoorPredatorAttackChance: 0.012,
  outdoorPredatorDamage: 12,
  indoorHealing: 0.035,
  outdoorHunger: 0.05
};
