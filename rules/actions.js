// Costs are added to hunger; food, wood and seeds go to village inventory.
export const ACTIONS = {
  walk: { hungerCost: 1 },
  forage: { hungerCost: 2, berriesTake: 0.7, toolBonus: 0.25, thatchTake: 2.5, wanderChance: 0.46, berrySeedChance: 0.22 },
  eatStoredFood: { hungerCost: 0, seekWhenHungerAbove: 50, houseReach: 2 },
  chopTree: { hungerCost: 7, treeDamage: 50, woodPerAction: 4, seedChance: 0.25, selectionChance: 0.22, woodBelow: 60, maximumWorkerHunger: 70 },
  plantTree: { hungerCost: 4, seedCost: 1, minimumVillageSeeds: 2, selectionChance: 0.08, maximumWorkerHunger: 75 },
  gatherStone: { hungerCost: 3, stonePerAction: 2, selectionChance: 0.3, dedicatedWorkerChance: 0.45, maximumWorkerHunger: 75 },
  buildShelter: { hungerCost: 8, selectionChance: 0.3, workRadius: 4, maximumWorkerHunger: 70 },
  openFarmPlot: { hungerCost: 7, selectionChance: 0.25, workRadius: 4, maximumWorkerHunger: 70 },
  farm: { hungerCost: 4, workRadius: 6, maximumWorkerHunger: 65 },
  hunt: { hungerCost: 10, searchRadius: 2, scoutRadius: 12, trackingSteps: 2, chanceWithoutTools: 0.52, chanceWithTools: 0.78, damage: 110, meatOnKill: 18, hunterFraction: 0.04, minimumHunters: 1, maximumHunterHunger: 101, injuryChance: 0.12, injuryDamage: 8 },
  rest: { hungerCost: 0, healthRecovery: 2, whenHealthBelow: 50, maximumHunger: 55 }
};
