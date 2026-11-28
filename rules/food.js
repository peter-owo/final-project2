// Amounts are food units. Nutrition is hunger reduced by one fresh unit.
export const FOOD = {
  berries: { name: '採集物', nutrition: 3, freshnessLossPerMonth: 42 },
  grain: { name: '穀物', nutrition: 9, freshnessLossPerMonth: 10 },
  meat: { name: '肉', nutrition: 24, freshnessLossPerMonth: 18 }
};

export const STORAGE = {
  capacityPerHouse: 18,
  initialBerries: 12,
  initialMeat: 18,
  discardBelowFreshness: 10,
  warmSpoilageMultiplier: 1.3,
  coldSpoilageMultiplier: 0.7,
  smokedMeatMultiplier: 0.72,
  hotTemperature: 30,
  coldTemperature: 8,
  mealTargetHunger: 25,
  maximumUnitsPerMeal: 3,
  minimumMealNutrition: 18,
  shortageNutritionPerPerson: 20,
  lowFoodLogCooldownMonths: 6
};

export const HOUSE = {
  maximumHealth: 100,
  monthlyWear: 0.04,
  fireDamagePerMonth: 30,
  floodDamagePerMonth: 18,
  repairBelowHealth: 55,
  repairHealth: 40,
  repairWood: 5,
  repairHunger: 6,
  repairSelectionChance: 0.35,
  siteRadius: 6
};
