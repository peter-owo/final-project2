import { LIFE, HUMAN, HOUSE, BUILDINGS } from '../../../rules/index.js';
import { clamp, distance } from '../math.js';

export const settlementSystem = {
  findHouseSite() {
    const center = this.village;
    const sites = this.nearbyCells(center, HOUSE.siteRadius, cell => (cell.terrain === 'grass' || cell.terrain === 'forest') && distance(cell, center) > 0 && (!cell.ownerSettlementId || cell.ownerSettlementId === this.village.id) && !cell.barrier && !this.village.houses.some(house => house.x === cell.x && house.y === cell.y) && !this.village.construction.some(site => site.x === cell.x && site.y === cell.y) && !this.penAt(cell.x, cell.y) && !this.village.penConstruction.some(site => distance(site, cell) <= 1) && !this.village.fields.some(field => field.x === cell.x && field.y === cell.y) && !cell.hazard);
    sites.sort((a, b) => distance(a, center) - distance(b, center));
    const reachable = sites.slice(0, 24).filter(site => this.pathStep(center, site));
    return reachable.length ? reachable[Math.floor(this.rand() * Math.min(reachable.length, 12))] : null;
  },

  makeHouse(type, site) { return { id: ++this.id, type, x: site.x, y: site.y, health: BUILDINGS[type].health, age: 0, ownerId: this.village?.polityId ?? null, managingSettlementId: this.village?.id ?? null, lastUsedTime: this.month, lastMaintainedTime: this.month, condition: 100, occupancy: 0, abandonmentStatus: 'managed', repairCost: 0, reuseValue: BUILDINGS[type].residents * 5 + BUILDINGS[type].storage }; },

  homeOf(person) { return (this.settlements?.flatMap(place => place.houses) || this.village.houses).find(house => house.id === person.homeId) || null; },

  shelterOf(person) { return this.homeOf(person) || (this.settlements?.flatMap(place => place.houses) || this.village.houses).find(house => house.id === person.temporaryShelterId) || this.settlementOf(person)?.camp || null; },

  assignInitialHomes() {
    const occupancy = new Map(this.village.houses.map(house => [house.id, 0]));
    for (const person of this.people) {
      const home = this.village.houses.filter(house => occupancy.get(house.id) < BUILDINGS[house.type].residents).sort((a, b) => distance(person, a) - distance(person, b))[0];
      if (home) { person.homeId = home.id; occupancy.set(home.id, occupancy.get(home.id) + 1); }
    }
  },

  assignHomes() {
    for (const person of this.people) {
      if (person.homeId != null && !this.homeOf(person)) { person.homeId = null; person.relocationCooldownUntil = 0; }
      if (person.temporaryShelterId != null && !(this.settlements?.flatMap(place => place.houses) || this.village.houses).some(house => house.id === person.temporaryShelterId)) person.temporaryShelterId = null;
      if (person.longTask?.type === 'relocate' && !(this.settlements?.flatMap(place => place.houses) || this.village.houses).some(house => house.id === person.longTask.targetId)) this.cancelLongTask(person, '目標房屋已倒塌');
    }
    this.village.reservations = this.village.reservations.filter(reservation => this.people.some(person => person.id === reservation.personId) && this.village.houses.some(house => house.id === reservation.houseId));
  },

  housingCapacity() { return this.village.houses.reduce((sum, house) => sum + BUILDINGS[house.type].residents, 0); },

  updateHouses() {
    if (this.village.camp) {
      const camp = this.village.camp;
      camp.health -= BUILDINGS.camp.wear + (this.getCell(camp.x, camp.y)?.hazard === 'fire' ? HOUSE.fireDamagePerMonth : 0);
      if (camp.health <= 0) { this.village.camp = null; this.log(`${this.village.name}的營地倒塌。`, 'loss', { action: 'camp-destroyed', settlementId: this.village.id }); }
    }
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
      const cell = this.getCell(site.x, site.y);
      // Tree clearance is included in the paid construction work; no wood is created.
      cell.tree = null;
      cell.landPreparation = 100; cell.development = Math.max(cell.development || 0, 55); cell.landUse = 'residential'; cell.ownerSettlementId = this.village.id;
      if (cell.terrain === 'forest' && !cell.tree) { cell.terrain = 'grass'; this.markTopologyChanged(); }
      this.log(`${BUILDINGS[site.type].name}在 (${site.x}, ${site.y}) 完工，${site.type === 'granary' ? `增加 ${BUILDINGS[site.type].storage} 份儲存量` : `可住 ${BUILDINGS[site.type].residents} 人`}。`, 'normal');
    }
    if (completed.length) this.assignHomes();
  },

  updateVillage() {
    if (this.weather === 'cold') for (const p of this.residents(this.village)) if (p.sheltered && this.knows(p, 'fire')) p.health = clamp(p.health + HUMAN.fireHealingInCold, 0, LIFE.maximumHealth);
    this.village.soil = this.village.fields.length ? Math.round(this.village.fields.reduce((sum, field) => sum + field.soil, 0) / this.village.fields.length) : 85;
  }
};
