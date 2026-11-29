export const PRODUCTION = {
  forecastMonths: 36, foodForecastMonths: 3, historyMonths: 12, planningIntervalMonths: 1,
  utilityWeights: { longTermReturn: 0.25, environmentFit: 0.15, productionStability: 0.15, laborEfficiency: 0.10, landEfficiency: 0.10, knowledgeExperience: 0.10, diversificationValue: 0.10, learningValue: 0.05 },
  reference: { monthlyNutrition: 30, laborNutrition: 18, landNutrition: 10, materialLaborDays: { wood: 1.5, thatch: 0.7, stone: 2.5, seeds: 1 } },
  initialPreference: 50, preferenceLearningRate: 0.10, preferenceMaxUtilityBonus: 10,
  strategySwitchMargin: 10, strategySwitchDurationMonths: 2, failedInvestmentCooldownMonths: 3,
  dominantFoodSourceRatio: 0.70, explorationLaborBudgetRatio: 0.10, explorationMinFoodReserveDays: 30, maxProductionExperiments: 2,
  foodReserveDays: { emergency: 7, unstable: 30, stable: 90 },
  husbandry: { expansionWarningRatio: 0.80, targetFeedCoverageRatio: 1.25, assessmentDays: 30, expansionCooldownMonths: 2, emptyPastureCooldownMonths: 3 }
};
