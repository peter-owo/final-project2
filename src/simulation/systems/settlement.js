import { VILLAGE, LIFE, HUMAN, ACTIONS, TECHNOLOGY, HOUSE, BUILDINGS } from '../../../rules/index.js';
import { clamp, distance } from '../math.js';

export const settlementSystem = {
  findHouseSite() {
    const center = this.village;
    const sites = this.landCells().filter(cell => (cell.terrain === 'grass' || cell.terrain === 'forest') && distance(cell, center) > 0 && distance(cell, center) <= HOUSE.siteRadius && !this.village.houses.some(house => house.x === cell.x && house.y === cell.y) && !this.village.construction.some(site => site.x === cell.x && site.y === cell.y) && !cell.hazard);
    sites.sort((a, b) => distance(a, center) - distance(b, center));
    return sites.length ? sites[Math.floor(this.rand() * Math.min(sites.length, 12))] : null;
  },

  makeHouse(type, site) { return { id: ++this.id, type, x: site.x, y: site.y, health: BUILDINGS[type].health, age: 0 }; },

  homeOf(person) { return this.village.houses.find(house => house.id === person.homeId) || null; },

  assignHomes() {
    const occupancy = new Map(this.village.houses.map(house => [house.id, 0]));
    for (const person of this.people) {
      if (this.homeOf(person)) occupancy.set(person.homeId, occupancy.get(person.homeId) + 1);
      else person.homeId = null;
    }
    for (const person of this.people) {
      if (person.homeId !== null) continue;
      const home = this.village.houses.filter(house => occupancy.get(house.id) < BUILDINGS[house.type].residents).sort((a, b) => distance(person, a) - distance(person, b))[0];
      if (home) { person.homeId = home.id; occupancy.set(home.id, occupancy.get(home.id) + 1); }
    }
  },

  housingCapacity() { return this.village.houses.reduce((sum, house) => sum + BUILDINGS[house.type].residents, 0); },

  updateHouses() {
    const before = this.village.houses.length;
    for (const house of this.village.houses) {
      house.age++;
      house.health -= BUILDINGS[house.type].wear;
      const hazard = this.getCell(house.x, house.y)?.hazard;
      if (hazard === 'fire') house.health -= HOUSE.fireDamagePerMonth;
      if (hazard === 'flood') house.health -= HOUSE.floodDamagePerMonth;
    }
    this.village.houses = this.village.houses.filter(house => house.health > 0);
    if (before > this.village.houses.length) this.log(`${before - this.village.houses.length} 間房子倒塌，倉庫容量下降。`, 'loss');
    this.assignHomes();
    this.enforceStorageCapacity();
  },

  finishConstruction() {
    const completed = this.village.construction.filter(site => site.progress >= BUILDINGS[site.type].work);
    this.village.construction = this.village.construction.filter(site => site.progress < BUILDINGS[site.type].work);
    for (const site of completed) {
      this.village.houses.push(this.makeHouse(site.type, site));
      this.getCell(site.x, site.y).tree = null;
      this.log(`${BUILDINGS[site.type].name}在 (${site.x}, ${site.y}) 完工，可住 ${BUILDINGS[site.type].residents} 人。`, 'normal');
    }
    if (completed.length) this.assignHomes();
  },

  updateVillage() {
    if (!this.technology.fire && this.village.wood >= TECHNOLOGY.fire.woodNeeded && this.month >= TECHNOLOGY.fire.earliestMonth) {
      this.technology.fire = true; this.village.wood -= TECHNOLOGY.fire.woodCost; this.log('村民學會保存火種，寒冷時存活率提高。', 'discovery');
    }
    if (!this.technology.tools && this.technology.fire && this.village.stone >= TECHNOLOGY.tools.stoneNeeded) {
      this.technology.tools = true; this.village.stone -= TECHNOLOGY.tools.stoneCost; this.log('村民打造石器，採集更有效率。', 'discovery');
    }
    if (!this.technology.farming && this.technology.tools && this.month >= TECHNOLOGY.farming.earliestMonth && this.storedNutrition() > TECHNOLOGY.farming.foodNeeded) {
      this.technology.farming = true; this.village.farmPlots = VILLAGE.initialFarmPlots; this.log('村民開始耕作，定居地周圍的糧食更穩定。', 'discovery');
    }
    if (this.technology.fire && this.weather === 'cold') for (const p of this.people) if (p.sheltered) p.health = clamp(p.health + HUMAN.fireHealingInCold, 0, LIFE.maximumHealth);
    this.village.soil = clamp(this.village.soil + ACTIONS.farm.soilRecoveryPerMonth, 0, 100);
  }
};
