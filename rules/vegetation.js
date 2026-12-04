// Biomass and seeds use local game units. Heat tolerance is expressed in Celsius.
export const VEGETATION = {
  grass: { growth: 0.12, maximum: 70, waterMin: 15, waterIdeal: 48, temperatureMin: -3, temperatureMax: 42, reproduction: 0.015, germination: 0.02, droughtTolerance: 0.8, shadeTolerance: 0.6, litterRate: 0.003 },
  shrub: { growth: 0.065, maximum: 40, waterMin: 20, waterIdeal: 55, temperatureMin: -5, temperatureMax: 38, reproduction: 0.01, germination: 0.009, droughtTolerance: 0.65, shadeTolerance: 0.8, litterRate: 0.002 },
  wildGrain: { growth: 0.09, maximum: 36, waterMin: 18, waterIdeal: 50, temperatureMin: 1, temperatureMax: 36, reproduction: 0.022, germination: 0.018, droughtTolerance: 0.7, shadeTolerance: 0.35, litterRate: 0.004 },
  roots: { growth: 0.048, maximum: 32, waterMin: 14, waterIdeal: 42, temperatureMin: -7, temperatureMax: 37, reproduction: 0.008, germination: 0.006, droughtTolerance: 0.9, shadeTolerance: 0.7, litterRate: 0.002 }
};
export const SOIL = {
  initialNutrients: 55,
  initialOrganic: 18,
  decomposition: 0.02,
  mineralization: 0.0003,
  nutrientPerBiomass: 0.018,
  runoffErosion: 0.0006,
  nutrientFromLitter: 0.3,
  nutrientFromOrganic: 0.2,
  nutrientFromDung: 0.8,
  fertilityResponse: 0.002
};
