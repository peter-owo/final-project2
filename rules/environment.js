// Temperature is in Celsius; moisture and vegetation use 0–100 scales.
export const WEATHER = {
  clear: { name: '晴朗', icon: '☀', temperature: 24, plant: 1, water: 0 },
  rain: { name: '降雨', icon: '☂', temperature: 19, plant: 1.55, water: 12 },
  storm: { name: '暴風雨', icon: '☁', temperature: 16, plant: 0.75, water: 25 },
  drought: { name: '乾旱', icon: '☀', temperature: 34, plant: 0.17, water: -16 },
  cold: { name: '寒流', icon: '❄', temperature: 3, plant: 0.42, water: 0 }
};

export const CLIMATE = {
  moistureEvaporation: 4,
  moistureVariation: 8,
  initialMoistureMin: 45,
  initialMoistureRandom: 35,
  plantMoistureBase: 0.35,
  naturalFloodChanceDuringStorm: 0.05,
  lightningChanceDuringStorm: 0.25,
  coldHealthDamage: 2,
  heatHealthDamage: 1.5,
  safeTemperatureMin: 8,
  safeTemperatureMax: 32,
  seasonTemperatureOffset: { 春: 0, 夏: 5, 秋: -2, 冬: -8 },
  weatherChance: { winterCold: 0.24, normalCold: 0.03, storm: 0.11, rain: 0.30, drought: 0.03 }
};

export const PLANTS = { initialMin: 30, initialRandom: 48, maximumBiomass: 100, minimumForage: 0.3, minimumSearch: 0.5, searchRadius: 5, berryGrowth: 0.8, berryCapacity: 15, thatchGrowth: 0.7, thatchCapacity: 35, fertilityRecovery: 0.0004, grazingFertilityLoss: 0.0003 };

export const TREE = {
  initialChanceInForest: 0.68,
  initialChanceInGrass: 0.035,
  initialAgeMin: 12,
  initialAgeRandom: 45,
  maxHealth: 100,
  matureAge: 30,
  maxAge: 360,
  oldAgeDamage: 3,
  monthlyHealing: 1,
  growSizePerMonth: 1.6,
  maximumSize: 100,
  moistureMinimum: 22,
  moistureIdeal: 45,
  droughtHealthDamage: 5,
  fireHealthDamage: 34,
  naturalSeedChance: 0.006,
  seedDropChance: 0.035,
  woodPerSize: 0.04,
  minimumChopSize: 35,
  plantSize: 7,
  plantHealth: 75
};

export const EVENTS = {
  meteor: { name: '隕石', radius: 4, hazardMonths: 12, humanDamage: 82, animalDamage: 90, houseDamage: 120 },
  dinosaur: { name: '恐龍', count: 2, initialAge: 40 },
  plague: { name: '瘟疫', radius: 8, infectionChance: 0.5, durationMin: 7, durationRandom: 5 },
  fire: { name: '野火', radius: 3, hazardMonths: 4, plantsMultiplier: 0.15, plantLossPerMonth: 15, humanDamagePerMonth: 30, animalDamagePerMonth: 38 },
  flood: { name: '洪水', radius: 5, hazardMonths: 3, plantsMultiplier: 0.6, humanDamagePerMonth: 15, animalDamagePerMonth: 14 },
  drought: { name: '乾旱', durationMonths: 10 },
  storm: { name: '暴風雨', durationMonths: 4 }
};

export const FIRE = {
  initialIntensity: 1.4,
  maximumIntensity: 5,
  plantBurnPerIntensity: 0.7,
  treeDamagePerIntensity: 0.8,
  smokePerIntensity: 1.5,
  ashNutrientsPerBiomass: 0.18,
  rainSuppression: 0.13,
  wetSuppression: 0.012,
  spreadBaseChance: 0.03,
  spreadFuelMinimum: 8
};
