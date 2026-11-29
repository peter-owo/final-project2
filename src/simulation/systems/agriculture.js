import { ACTIONS, CROPS, LIFE, TERRAIN, WEATHER, FOOD } from '../../../rules/index.js';
import { clamp, distance } from '../math.js';

export const agricultureSystem = {
  updateCrops() {
    for (const field of this.village.fields) {
      const cell = this.getCell(field.x, field.y);
      if (!cell || cell.hazard === 'fire' || cell.hazard === 'flood') {
        if (field.phase !== 'fallow') this.log(`(${field.x}, ${field.y}) 的作物因災害損失。`, 'loss');
        field.phase = 'fallow'; field.age = 0; field.care = 0;
        continue;
      }
      if (field.phase === 'fallow') { field.soil = Math.min(100, field.soil + CROPS.fallowSoilRecovery); continue; }
      if (field.phase === 'ripe') {
        field.ripeAge = (field.ripeAge || 0) + 1;
        if (field.ripeAge >= CROPS.ripeMonths) { field.phase = 'fallow'; field.age = 0; this.log(`(${field.x}, ${field.y}) 的作物未及時收割而損失。`, 'loss'); }
        continue;
      }
      if (field.phase !== 'growing') continue;
      field.age++;
      const water = clamp(cell.moisture / 60, 0, 1);
      field.viability = clamp(field.viability + (cell.moisture < CROPS.minimumMoisture ? -0.3 : 0.02) + field.care * CROPS.careBonus, 0, 1);
      field.growth += CROPS.monthlyGrowth * WEATHER[this.weather].plant * water;
      field.care = 0;
      if (field.viability <= 0) {
        field.phase = 'fallow'; field.age = 0;
        this.log(`(${field.x}, ${field.y}) 的作物枯死，播下的種子沒有收成。`, 'loss');
      } else if (field.age >= CROPS.growthMonths) { field.phase = 'ripe'; field.ripeAge = 0; }
    }
  },

  shouldExpandFarm() {
    if (this.village.development?.month === this.month) return this.village.development.needs.farm > 0;
    return this.residents(this.village).length > 0 && this.storedNutrition() < this.residents(this.village).length * CROPS.minimumStoredNutritionPerPerson;
  },

  openFarmPlot(person) {
    if (!this.knows(person, 'farming') || person.hunger >= ACTIONS.openFarmPlot.maximumWorkerHunger || distance(person, this.village) > ACTIONS.openFarmPlot.workRadius) return false;
    if (this.village.wood < CROPS.plotWoodCost || this.village.seeds < CROPS.plotSeedCost) return false;
    const sites = this.nearbyCells(this.village, CROPS.plotRadius, cell => (cell.terrain === 'grass' || cell.terrain === 'valley') && (!cell.ownerSettlementId || cell.ownerSettlementId === this.village.id) && !cell.hazard && !cell.barrier && !cell.tree && !cell.settlement && !this.village.fields.some(field => field.x === cell.x && field.y === cell.y) && !this.penAt(cell.x, cell.y) && !this.village.penConstruction.some(site => distance(site, cell) <= 1) && !this.village.houses.some(house => house.x === cell.x && house.y === cell.y) && !this.village.construction.some(site => site.x === cell.x && site.y === cell.y));
    sites.sort((a, b) => b.fertility * b.moisture - a.fertility * a.moisture);
    const cell = sites.find(site => this.pathStep(this.village, site));
    if (!cell) return false;
    this.village.wood -= CROPS.plotWoodCost;
    this.village.seeds -= CROPS.plotSeedCost;
    this.village.fields.push({ id: ++this.id, x: cell.x, y: cell.y, phase: 'growing', age: 0, growth: 0, viability: 1, damage: 0, lastDamageMonth: null, care: 0, soil: Math.round(cell.fertility * 100), managerId: person.id, ownerId: this.village.polityId, managingSettlementId: this.village.id, lastUsedTime: this.month, lastMaintainedTime: this.month, condition: 100, occupancy: 1, abandonmentStatus: 'managed', repairCost: 0, reuseValue: 17 });
    cell.landPreparation = 100; cell.development = Math.max(cell.development || 0, 60); cell.landUse = 'farm'; cell.ownerSettlementId = this.village.id;
    this.village.farmPlots = this.village.fields.length;
    person.hunger = clamp(person.hunger + ACTIONS.openFarmPlot.hungerCost, 0, LIFE.maximumHunger);
    person.task = '開田與播種';
    this.log(`${person.id} 號村民在 (${cell.x}, ${cell.y}) 開闢農田並播種。`, 'normal', { actorId: person.id, x: cell.x, y: cell.y, action: 'open-farm' });
    return true;
  },

  farm(person) {
    if (!this.knows(person, 'farming') || this.village.fields.every(field => field.lastWorkedMonth === this.month) || distance(person, this.village) > ACTIONS.farm.workRadius || person.hunger >= ACTIONS.farm.maximumWorkerHunger) return false;
    const sowLimit = Math.max(1, Math.ceil(this.village.fields.length / 5));
    const candidates = this.village.fields.filter(field => field.lastWorkedMonth !== this.month && (field.phase !== 'fallow' || (this.village.sownThisMonth || 0) < sowLimit)).sort((a, b) => (a.phase === 'ripe' ? -2 : a.phase === 'fallow' ? -1 : 0) - (b.phase === 'ripe' ? -2 : b.phase === 'fallow' ? -1 : 0));
    const field = candidates[0];
    if (!field) return false;
    this.recordLandActivity(field.x, field.y, person.settlementId, 3, 'farm');
    if (field.phase === 'fallow') {
      if (this.village.seeds < CROPS.seedCost) return false;
      this.village.seeds -= CROPS.seedCost;
      this.village.farmFoodInputThisMonth = (this.village.farmFoodInputThisMonth || 0) + CROPS.seedCost * FOOD.grain.nutrition;
      this.village.sownThisMonth = (this.village.sownThisMonth || 0) + 1;
      field.phase = 'growing'; field.age = 0; field.growth = 0; field.viability = 1; field.damage = 0; field.care = 0; field.ripeAge = 0;
      person.task = '播種';
    } else if (field.phase === 'ripe') {
      const cell = this.getCell(field.x, field.y);
      const harvest = Math.max(0, CROPS.maximumYield * field.viability * clamp(field.growth / CROPS.growthMonths, 0, 1.2) * (field.soil / 100) * clamp(cell.fertility / TERRAIN[cell.terrain].fertility, 0.2, 1.2) * this.workEfficiency(person, 'farming'));
      if (harvest >= CROPS.minimumHarvest) {
        this.storeFood('grain', harvest);
        this.village.harvestNutritionThisMonth = (this.village.harvestNutritionThisMonth || 0) + harvest * 9;
        this.village.seeds += CROPS.seedReturn;
        this.log(`${person.id} 號村民從 (${field.x}, ${field.y}) 收成 ${harvest.toFixed(1)} 單位穀物。`, 'food', { actorId: person.id, x: field.x, y: field.y, amount: harvest, action: 'harvest' });
      }
      field.soil = Math.max(0, field.soil - CROPS.soilUseAtHarvest);
      field.phase = 'fallow'; field.age = 0; field.growth = 0; field.care = 0;
      person.task = '收割';
    } else {
      field.care = 1;
      person.task = '照護作物';
    }
    field.lastWorkedMonth = this.month;
    this.farmWorkersThisMonth++;
    this.village.farmLaborThisMonth = (this.village.farmLaborThisMonth || 0) + 1;
    this.recordWorkSkill(person, 'farming');
    person.hunger = clamp(person.hunger + ACTIONS.farm.hungerCost, 0, LIFE.maximumHunger);
    return true;
  }
};
