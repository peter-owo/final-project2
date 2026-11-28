import { TERRAIN, LIFE, ANIMAL, PLANTS, TREE, ACTIONS, HOUSE, BUILDINGS } from '../../../rules/index.js';
import { clamp, distance } from '../math.js';

export const workSystem = {
  chopTree(person, cell) {
    if (!cell?.tree || cell.tree.size < TREE.minimumChopSize || person.hunger >= ACTIONS.chopTree.maximumWorkerHunger) return false;
    person.hunger = clamp(person.hunger + ACTIONS.chopTree.hungerCost, 0, LIFE.maximumHunger);
    cell.tree.health -= ACTIONS.chopTree.treeDamage;
    this.village.wood += Math.floor(ACTIONS.chopTree.woodPerAction + cell.tree.size * TREE.woodPerSize);
    if (this.rand() < ACTIONS.chopTree.seedChance) this.village.seeds++;
    if (cell.tree.health <= 0) cell.tree = null;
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
    if (!cell || (cell.berries <= PLANTS.minimumForage && cell.thatch <= 1)) return false;
    const gathered = Math.min(cell.berries, ACTIONS.forage.berriesTake + (this.knows(person, 'tools') ? ACTIONS.forage.toolBonus : 0));
    const thatch = Math.min(cell.thatch, ACTIONS.forage.thatchTake);
    cell.berries -= gathered;
    cell.thatch -= thatch;
    this.village.thatch += thatch;
    person.hunger = clamp(person.hunger + ACTIONS.forage.hungerCost, 0, LIFE.maximumHunger);
    this.storeFood('berries', gathered);
    if (gathered > 0 && this.rand() < ACTIONS.forage.berrySeedChance) this.village.seeds++;
    person.task = gathered > 0 ? '採集食物' : '割取茅草';
    if (cell.tree && cell.tree.age >= TREE.matureAge && this.rand() < TREE.seedDropChance) this.village.seeds++;
    if (cell.terrain === 'hill' && cell.stoneDeposit >= ACTIONS.gatherStone.stonePerAction && this.rand() < ACTIONS.gatherStone.selectionChance) { this.village.stone += ACTIONS.gatherStone.stonePerAction; cell.stoneDeposit -= ACTIONS.gatherStone.stonePerAction; person.hunger += ACTIONS.gatherStone.hungerCost; }
    return true;
  },

  hunt(person, prey) {
    if (!prey || prey.health <= 0 || prey.enclosureId != null || prey.ledById != null || distance(person, prey) > ACTIONS.hunt.searchRadius || person.hunger >= ACTIONS.hunt.maximumHunterHunger) return false;
    person.hunger = clamp(person.hunger + ACTIONS.hunt.hungerCost, 0, LIFE.maximumHunger);
    if (this.rand() < (this.knows(person, 'tools') ? ACTIONS.hunt.chanceWithTools : ACTIONS.hunt.chanceWithoutTools)) {
      prey.health -= ACTIONS.hunt.damage;
      prey.injury += ACTIONS.hunt.damage * ANIMAL.preyWoundFraction;
      if (prey.health <= 0) this.storeFood('meat', ACTIONS.hunt.meatOnKill);
    }
    if (this.rand() < ACTIONS.hunt.injuryChance) { person.health -= ACTIONS.hunt.injuryDamage; person.injury += ACTIONS.hunt.injuryDamage; }
    person.task = '狩獵';
    return true;
  },

  buildShelter(person) {
    const needed = this.housingCapacity() + this.village.construction.reduce((sum, site) => sum + BUILDINGS[site.type].residents, 0) < this.people.length + 2;
    const site = this.findHouseSite();
    const type = ['stone', 'wood', 'thatch'].find(key => Object.entries(BUILDINGS[key].materials).every(([resource, amount]) => this.village[resource] >= amount));
    if (!site || !needed || !type || person.hunger >= ACTIONS.buildShelter.maximumWorkerHunger || distance(person, this.village) > ACTIONS.buildShelter.workRadius) return false;
    for (const [resource, amount] of Object.entries(BUILDINGS[type].materials)) this.village[resource] -= amount;
    this.village.construction.push({ id: ++this.id, type, x: site.x, y: site.y, progress: 0, workers: 0 });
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
    person.hunger = clamp(person.hunger + HOUSE.repairHunger, 0, LIFE.maximumHunger);
    person.task = '修理房子';
    this.log(`村民修理了 (${house.x}, ${house.y}) 的房子。`, 'normal');
    return true;
  }
};
