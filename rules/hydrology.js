// Millimetres per tile per simulated day. The ledger accounts for rain, evaporation,
// transpiration and surface/deep discharge to the sea; tile transfers conserve water.
export const HYDROLOGY = {
  soilCapacity: { sand: 45, grass: 100, forest: 120, hill: 70, mountain: 45, valley: 135, water: 0 },
  initialGroundwater: 70,
  initialRiverWater: 180,
  initialLakeWater: 300,
  rain: { clear: 0, rain: 5, storm: 11, drought: 0, cold: 1.5 },
  evaporationBase: 0.18,
  evaporationHeat: 0.016,
  surfaceEvaporationPerStoredUnit: 0.002,
  vegetationUptake: 0.28,
  infiltration: 0.15,
  runoffFraction: 0.08,
  riverBaseflow: 0.05,
  rechargeFraction: 0.08,
  deepGroundwaterOutflow: 0.003,
  floodSurfaceThreshold: 35
};
