// World rules are public; a person's knowledge is stored only on that person.
// Durations are months. Material costs are removed when an experiment begins.
export const KNOWLEDGE = {
  fire: { name: '保存火種', observation: 'wildfire', evidence: 1, duration: 2, materials: { wood: 3 }, hungerCost: 2, baseChance: 0.7 },
  tools: { name: '石製工具', observation: 'stone', evidence: 2, duration: 2, materials: { stone: 2, wood: 1 }, hungerCost: 2, baseChance: 0.72 },
  farming: { name: '種植作物', observation: 'regrowth', evidence: 3, duration: 4, materials: { seeds: 2, wood: 2 }, hungerCost: 3, baseChance: 0.44 },
  husbandry: { name: '動物照護', observation: 'animal-care', evidence: 2, duration: 3, materials: { wood: 1 }, hungerCost: 2, baseChance: 0.6 },
  defense: { name: '防禦建設', observation: 'threat', evidence: 2, duration: 2, materials: { wood: 2, stone: 1 }, hungerCost: 3, baseChance: 0.7 }
};

export const COGNITION = {
  observationRadius: 2,
  fireObservationRadius: 6,
  communicationRadius: 2,
  foodReservePerPerson: 3,
  safeHunger: 55,
  minimumHealth: 50,
  researchFoodFraction: 0.35,
  teachingChance: 0.35,
  evidenceBonus: 0.045,
  failureEvidence: 1,
  experimentSiteRadius: 4,
  cultivationTrialFood: 4
};

export const CROPS = {
  growthMonths: 4,
  seedCost: 1,
  seedReturn: 3,
  minimumMoisture: 15,
  monthlyGrowth: 1,
  careBonus: 0.2,
  maximumYield: 14,
  minimumHarvest: 1,
  plotWoodCost: 2,
  plotSeedCost: 1,
  plotRadius: 5,
  fallowSoilRecovery: 1,
  soilUseAtHarvest: 5,
  trialMinGrowth: 1.4,
  peopleSupportedPerField: 2,
  minimumWildPreyPerPerson: 1.5,
  minimumStoredNutritionPerPerson: 18,
  ripeMonths: 3
};
