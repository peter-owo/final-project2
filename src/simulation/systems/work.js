import { TERRAIN, LIFE, ANIMAL, PLANTS, TREE, ACTIONS, HOUSE, BUILDINGS, FOOD } from '../../../rules/index.js';
import { clamp, distance } from '../math.js';

export const workSystem = {
  cargoAmount(person) { return (person.cargo || []).reduce((sum, item) => sum + item.amount, 0); },
  packCargo(person, type, amount) {
    person.cargo ||= [];
    const packed = Math.min(Math.max(0, 12 - this.cargoAmount(person)), amount);
    if (packed > 0) person.cargo.push({ type, amount: packed });
    return packed;
  },
  deliverCargo(person) {
    if (!person.cargo?.length || distance(person, this.village) > 1) return false;
    for (const item of person.cargo) {
      if (item.type === 'berries' || item.type === 'meat' || item.type === 'grain') this.storeFood(item.type, item.amount);
      else this.village[item.type] += item.amount;
    }
    person.cargo = [];
    person.task = '運送物資到聚落';
    return true;
  },
  chopTree(person, cell) {
    if (!cell?.tree || cell.tree.size < TREE.minimumChopSize || person.hunger >= ACTIONS.chopTree.maximumWorkerHunger || this.cargoAmount(person) >= 12) return false;
    person.hunger = clamp(person.hunger + ACTIONS.chopTree.hungerCost, 0, LIFE.maximumHunger);
    cell.tree.health -= ACTIONS.chopTree.treeDamage;
    this.packCargo(person, 'wood', Math.floor(ACTIONS.chopTree.woodPerAction + cell.tree.size * TREE.woodPerSize));
    if (this.rand() < ACTIONS.chopTree.seedChance) this.village.seeds++;
    if (cell.tree.health <= 0) cell.tree = null;
    this.recordLandActivity(cell.x, cell.y, person.settlementId, 2, 'logging');
    person.task = '砍樹';
    return true;
  },

  plantTree(person, cell) {
    if (!cell || cell.tree || !TERRAIN[cell.terrain].canPlantTree || cell.moisture < TREE.moistureMinimum || this.village.seeds < ACTIONS.plantTree.seedCost || person.hunger >= ACTIONS.plantTree.maximumWorkerHunger) return false;
    person.hunger = clamp(person.hunger + ACTIONS.plantTree.hungerCost, 0, LIFE.maximumHunger);
    this.village.seeds -= ACTIONS.plantTree.seedCost;
    cell.tree = this.createTree();
    person.task = '種樹';
    return true;
  },

  forage(person, cell) {
    if (!cell || (cell.berries <= PLANTS.minimumForage && cell.thatch <= 1) || this.cargoAmount(person) >= 12) return false;
    const gathered = Math.min(cell.berries, (ACTIONS.forage.berriesTake + (this.knows(person, 'tools') ? ACTIONS.forage.toolBonus : 0)) * this.workEfficiency(person, 'gathering'), 12 - this.cargoAmount(person));
    const thatch = Math.min(cell.thatch, ACTIONS.forage.thatchTake, 12 - this.cargoAmount(person) - gathered);
    cell.berries -= gathered;
    cell.thatch -= thatch;
    this.recordLandActivity(cell.x, cell.y, person.settlementId, 1, 'gathering');
    this.packCargo(person, 'thatch', thatch);
    person.hunger = clamp(person.hunger + ACTIONS.forage.hungerCost, 0, LIFE.maximumHunger);
    this.packCargo(person, 'berries', gathered);
    this.village.gatherLaborThisMonth = (this.village.gatherLaborThisMonth || 0) + 1;
    this.recordWorkSkill(person, 'gathering');
    this.village.gatherNutritionThisMonth = (this.village.gatherNutritionThisMonth || 0) + gathered * FOOD.berries.nutrition;
    if (gathered > 0 && this.rand() < ACTIONS.forage.berrySeedChance) this.village.seeds++;
    person.task = gathered > 0 ? '採集食物' : '割取茅草';
    if (cell.tree && cell.tree.age >= TREE.matureAge && this.rand() < TREE.seedDropChance) this.village.seeds++;
    if (cell.terrain === 'hill' && cell.stoneDeposit >= ACTIONS.gatherStone.stonePerAction && this.rand() < ACTIONS.gatherStone.selectionChance) { this.packCargo(person, 'stone', ACTIONS.gatherStone.stonePerAction); cell.stoneDeposit -= ACTIONS.gatherStone.stonePerAction; person.hunger += ACTIONS.gatherStone.hungerCost; }
    return true;
  },

  hunt(person, prey) {
    if (!prey || prey.health <= 0 || prey.enclosureId != null || prey.ledById != null || distance(person, prey) > ACTIONS.hunt.searchRadius || person.hunger >= ACTIONS.hunt.maximumHunterHunger) return false;
    person.hunger = clamp(person.hunger + ACTIONS.hunt.hungerCost, 0, LIFE.maximumHunger);
    this.village.huntLaborThisMonth = (this.village.huntLaborThisMonth || 0) + 1;
    this.recordLandActivity(prey.x, prey.y, person.settlementId, 1, 'hunting');
    if (this.rand() < Math.min(0.95, (this.knows(person, 'tools') ? ACTIONS.hunt.chanceWithTools : ACTIONS.hunt.chanceWithoutTools) * this.workEfficiency(person, 'hunting'))) {
      prey.health -= ACTIONS.hunt.damage;
      prey.injury += ACTIONS.hunt.damage * ANIMAL.preyWoundFraction;
      if (prey.health <= 0) { prey.deathCause = 'hunting'; this.village.huntNutritionThisMonth = (this.village.huntNutritionThisMonth || 0) + this.packCargo(person, 'meat', ACTIONS.hunt.meatOnKill) * FOOD.meat.nutrition; }
    }
    if (this.rand() < ACTIONS.hunt.injuryChance) { person.health -= ACTIONS.hunt.injuryDamage; person.injury += ACTIONS.hunt.injuryDamage; }
    person.task = '狩獵';
    this.recordWorkSkill(person, 'hunting');
    return true;
  },

  buildShelter(person) {
    const residents = this.residents(this.village).length;
    const plannedHousing = this.village.construction.reduce((sum, site) => sum + BUILDINGS[site.type].residents, 0);
    const plannedStorage = this.village.construction.reduce((sum, site) => sum + BUILDINGS[site.type].storage, 0);
    const needsHousing = this.housingCapacity() + plannedHousing < residents + 2;
    const needsStorage = this.village.fields.length > 0 && this.storageCapacity() + plannedStorage < residents * 5;
    const needed = needsHousing || needsStorage;
    const site = this.findHouseSite();
    const affordable = key => Object.entries(BUILDINGS[key].materials).every(([resource, amount]) => this.village[resource] >= amount);
    const type = !needsHousing && needsStorage && affordable('granary') ? 'granary' : ['stone', 'wood', 'thatch'].find(affordable);
    if (!site || !needed || !type || person.hunger >= ACTIONS.buildShelter.maximumWorkerHunger || distance(person, this.village) > ACTIONS.buildShelter.workRadius) return false;
    for (const [resource, amount] of Object.entries(BUILDINGS[type].materials)) this.village[resource] -= amount;
    this.village.construction.push({ id: ++this.id, type, x: site.x, y: site.y, progress: 0, work: BUILDINGS[type].work, materials: { ...BUILDINGS[type].materials }, expectedBenefit: needsHousing ? BUILDINGS[type].residents : BUILDINGS[type].storage, participants: [], workers: 0 });
    person.hunger = clamp(person.hunger + ACTIONS.buildShelter.hungerCost, 0, LIFE.maximumHunger);
    person.task = `建造${BUILDINGS[type].name}`;
    this.log(`村民在 (${site.x}, ${site.y}) 開始建造${BUILDINGS[type].name}；材料已投入。`, 'normal');
    return true;
  },

  repairHouse(person) {
    const house = this.village.houses.find(h => h.health < BUILDINGS[h.type].health * HOUSE.repairBelowFraction && distance(person, h) <= ACTIONS.buildShelter.workRadius);
    if (!house || this.village.wood < HOUSE.repairWood || person.hunger >= ACTIONS.buildShelter.maximumWorkerHunger) return false;
    this.village.wood -= HOUSE.repairWood;
    house.health = Math.min(BUILDINGS[house.type].health, house.health + HOUSE.repairHealth);
    house.lastMaintainedTime = this.month;
    person.hunger = clamp(person.hunger + HOUSE.repairHunger, 0, LIFE.maximumHunger);
    person.task = '修理房子';
    this.log(`村民修理了 (${house.x}, ${house.y}) 的房子。`, 'normal');
    return true;
  }
};
