// The browser advances half-days; the ecology and population settle every 30 days.
export const WORLD = {
  width: 128,
  height: 96,
  monthsPerYear: 12,
  initialPeople: 16,
  initialHumanAgeYearsMin: 18,
  initialHumanAgeYearsRandom: 19,
  initialAnimalAgeMonthsRandom: 44,
  animalHabitatGroupSize: 6,
  wolfPackSize: 8,
  maximumPeople: 170,
  historyInterval: 3,
  historyLimit: 120
};

export const TERRAIN = {
  water: { name: '水域', fertility: 0, plantGrowth: 0, canPlantTree: false, moveCost: Infinity },
  sand: { name: '海岸', fertility: 0.23, plantGrowth: 3.3, canPlantTree: false, moveCost: 0.2 },
  grass: { name: '草地', fertility: 0.72, plantGrowth: 3.3, canPlantTree: true, moveCost: 0 },
  forest: { name: '森林', fertility: 0.90, plantGrowth: 4.2, canPlantTree: true, moveCost: 0.6 },
  hill: { name: '丘陵', fertility: 0.37, plantGrowth: 3.3, canPlantTree: false, moveCost: 1.1 },
  mountain: { name: '山脈', fertility: 0.12, plantGrowth: 1, canPlantTree: false, moveCost: 3 },
  valley: { name: '河谷', fertility: 0.96, plantGrowth: 4.8, canPlantTree: true, moveCost: 0.2 }
};

export const VILLAGE = {
  initialWood: 12,
  initialStone: 0,
  initialSeeds: 6,
  initialShelters: 3,
};
