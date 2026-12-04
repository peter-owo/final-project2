// Shared day-scale physiology, using game units rather than measured litres or kcal.
export const BIOLOGY = {
  thirstDamageAt: 90,
  dehydrationDamagePerDay: 0.6,
  drinkingRange: 1,
  plantWaterMinimumBiomass: 8,
  plantWaterMinimumSoil: 1,
  plantWaterLimit: 0.75,
  thirstPerMissingWater: 5,
  thirstRecoveryPerWater: 15,
  fatigueWorkGain: 1.3,
  fatigueTravelGain: 0.8,
  fatigueNightRecovery: 1.5,
  temperatureStressDamageAt: 70,
  temperatureStressDamage: 0.3,
  waterNeed: { human: 0.55, deer: 0.35, boar: 0.42, wolf: 0.35, dinosaur: 0.75 }
};
