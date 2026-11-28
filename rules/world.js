// One simulation step is one month. One map tile is one pixel-art world cell.
export const WORLD = {
  width: 44,
  height: 32,
  monthsPerYear: 12,
  initialPeople: 16,
  initialHumanAgeYearsMin: 18,
  initialHumanAgeYearsRandom: 19,
  initialAnimalAgeMonthsRandom: 44,
  animalHabitatGroupSize: 6,
  wolfPackSize: 8,
  maximumPeople: 170,
  historyInterval: 3,
  historyLimit: 120,
  logLimit: 80
};

export const TERRAIN = {
  water: { name: '海洋', fertility: 0, plantGrowth: 0, canPlantTree: false },
  sand: { name: '海岸', fertility: 0.23, plantGrowth: 3.3, canPlantTree: false },
  grass: { name: '草地', fertility: 0.72, plantGrowth: 3.3, canPlantTree: true },
  forest: { name: '森林', fertility: 0.90, plantGrowth: 4.2, canPlantTree: true },
  hill: { name: '丘陵', fertility: 0.37, plantGrowth: 3.3, canPlantTree: false }
};

export const VILLAGE = {
  initialFood: 75,
  initialWood: 12,
  initialStone: 0,
  initialSeeds: 6,
  initialShelters: 2,
  foodCapacity: 400,
  monthlyFoodUsePerPerson: 0.18,
  peoplePerShelter: 8,
  buildWood: 18,
  buildWoodThreshold: 22,
  buildWhenPeoplePerShelter: 7,
  initialFarmPlots: 2,
  peoplePerFarmPlot: 8,
  farmPlotWoodCost: 8,
  farmPlotSeedCost: 2
};
