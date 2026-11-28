// Costs are added to hunger; food, wood and seeds go to village inventory.
export const ACTIONS = {
  walk: { hungerCost: 1 },
  forage: { hungerCost: 2, plantTake: 3.7, toolBonus: 1.7, foodStoredRatio: 0.75, eatingHungerReductionPerPlant: 1.7, wanderChance: 0.46 },
  eatStoredFood: { hungerCost: 0, foodTakeMaximum: 12, hungerReductionPerFood: 2.3, seekWhenHungerAbove: 62 },
  chopTree: { hungerCost: 7, treeDamage: 50, woodPerAction: 4, seedChance: 0.25, selectionChance: 0.22, woodBelow: 60, maximumWorkerHunger: 70 },
  plantTree: { hungerCost: 4, seedCost: 1, minimumVillageSeeds: 2, selectionChance: 0.08, maximumWorkerHunger: 75 },
  gatherStone: { hungerCost: 3, stonePerAction: 1, selectionChance: 0.3, dedicatedWorkerChance: 0.12, maximumWorkerHunger: 65 },
  buildShelter: { hungerCost: 8, selectionChance: 0.3, workRadius: 4, maximumWorkerHunger: 70 },
  openFarmPlot: { hungerCost: 7, selectionChance: 0.25, workRadius: 4, maximumWorkerHunger: 70 },
  farm: { hungerCost: 4, selectionChance: 0.35, foodPerWorker: 8, workRadius: 4, maximumWorkerHunger: 70, harvestMoistureBase: 0.5 },
  hunt: { hungerCost: 10, searchRadius: 2, chanceWithoutTools: 0.2, chanceWithTools: 0.48, damage: 40, foodOnKill: 18, foodReservePerPerson: 2.5, maximumHunterHunger: 75, injuryChance: 0.12, injuryDamage: 8 },
  rest: { hungerCost: 0, healthRecovery: 2, whenHealthBelow: 50, maximumHunger: 55 }
};

export const TECHNOLOGY = {
  fire: { earliestMonth: 8, woodNeeded: 25, woodCost: 15 },
  tools: { stoneNeeded: 18, stoneCost: 15 },
  farming: { earliestMonth: 72, foodNeeded: 25 }
};
