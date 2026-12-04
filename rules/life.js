// Hunger: 0 = full, 100 = starving. Health: 0 = dead, 100 = healthy.
export const LIFE = {
  maximumHealth: 100,
  maximumHunger: 100,
  starvationAt: 90,
  starvationDamage: 10,
  healthyHungerBelow: 40,
  monthlyHealing: 1.6,
  oldAgeDamage: 2,
  diseaseDamageMin: 6,
  diseaseDamageRandom: 7,
  diseaseSpreadChance: 0.035,
  diseaseSpreadRadius: 1,
  diseaseDurationMin: 4,
  diseaseDurationRandom: 4,
  woundDamagePerPoint: 0.06,
  woundHealingPerMonth: 2
};

export const HUMAN = {
  name: '人類',
  initialHealth: 95,
  initialHungerMin: 35,
  initialHungerRandom: 20,
  monthlyHunger: 5,
  coldExtraHunger: 3,
  oldAgeStarts: 720,
  oldAgeDamageGrowth: 0.025,
  fertilityAgeMin: 216,
  fertilityAgeMax: 504,
  fertilityHungerBelow: 55,
  mateHungerBelow: 60,
  fertilityHealthAbove: 55,
  mateHealthAbove: 50,
  mateRadius: 5,
  pregnancyChance: 0.08,
  gestationMonths: 9,
  recoveryMonths: 12,
  foodReserveNutritionPerPerson: 10,
  homeRadius: 5,
  returnHomeChance: 0.55,
  dinosaurFleeRadius: 3,
  fireHealingInCold: 2
};

export const SPECIES = {
  deer: { name: '鹿', icon: '🦌', color: '#d9a75e', initial: 42, maturity: 12, maxAge: 150, gestation: 5, birthChance: 0.13, food: 6, prey: false, monthlyHunger: 4.2, mateRadius: 4, foodSearchRadius: 4, maximumPopulation: 140, temperatureMin: -5, temperatureMax: 34 },
  boar: { name: '野豬', icon: '🐗', color: '#9d7559', initial: 24, maturity: 16, maxAge: 140, gestation: 6, birthChance: 0.11, food: 7, prey: false, monthlyHunger: 4.2, mateRadius: 4, foodSearchRadius: 4, maximumPopulation: 140, temperatureMin: -2, temperatureMax: 35 },
  wolf: { name: '狼', icon: '🐺', color: '#97a8b2', initial: 6, maturity: 16, maxAge: 180, gestation: 5, birthChance: 0.14, food: 10, prey: true, monthlyHunger: 5.5, mateRadius: 6, foodSearchRadius: 6, maximumPopulation: 30, temperatureMin: -10, temperatureMax: 31, attackChance: 0.5, attackDamage: 60 },
  dinosaur: { name: '恐龍', icon: '🦖', color: '#bd7457', initial: 0, maturity: 26, maxAge: 220, gestation: 9, birthChance: 0.04, food: 17, prey: true, monthlyHunger: 6, mateRadius: 4, foodSearchRadius: 5, maximumPopulation: 140, temperatureMin: 8, temperatureMax: 36, attackChance: 0.40, attackDamage: 110, humanAttackChance: 0.35, humanAttackDamage: 35 }
};

export const ANIMAL = {
  initialHungerMin: 10,
  initialHungerRandom: 25,
  hungerForReproductionBelow: 32,
  mateHungerBelow: 45,
  healthForReproductionAbove: 55,
  grassFoodMinimum: 3,
  plantFoodForReproduction: 10,
  predatorPreyRadius: 6,
  predatorHuntAbove: 45,
  predatorDailyAttackIntervalDays: 60,
  predatorAvoidSettlementRadius: 8,
  mealHungerReduction: 2.1,
  huntingHungerReduction: 34,
  monthlyHealing: 2,
  oldAgeDamage: 8,
  starvationDamage: 11,
  recoveryExtraMonths: 4,
  temperatureDamage: 2,
  movementHungerCost: 1,
  forageWanderChance: 0.54,
  foodSearchMinimum: 12,
  preyWoundFraction: 0.25
};
