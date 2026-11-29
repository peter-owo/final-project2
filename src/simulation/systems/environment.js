import { TERRAIN, ANIMAL, WEATHER, CLIMATE, PLANTS, TREE, EVENTS } from '../../../rules/index.js';
import { clamp, distance } from '../math.js';

export const environmentSystem = {
  lightningFire() {
    const cell = this.randomLand(site => site.terrain === 'forest' && site.tree && !site.hazard);
    if (!cell) return;
    cell.hazard = 'fire'; cell.hazardMonths = 2;
    cell.tree.health -= TREE.fireHealthDamage;
    cell.plants *= 0.7; cell.berries *= 0.7;
    this.log(`雷擊引燃了 (${cell.x}, ${cell.y}) 的樹木。`, 'weather', { x: cell.x, y: cell.y, cause: 'lightning' });
  },

  chooseWeather() {
    if (this.forcedMonths > 0) { this.weather = this.forcedWeather; this.forcedMonths--; return; }
    const roll = this.rand();
    const winter = this.season === '冬';
    const chances = CLIMATE.weatherChance;
    const cold = winter ? chances.winterCold : chances.normalCold;
    this.weather = roll < cold ? 'cold' : roll < cold + chances.storm ? 'storm' : roll < cold + chances.storm + chances.rain ? 'rain' : roll < cold + chances.storm + chances.rain + chances.drought ? 'drought' : 'clear';
  },

  updateLand() {
    const weather = WEATHER[this.weather];
    for (const cell of this.landCells()) {
      cell.moisture = clamp(cell.moisture + weather.water + (this.rand() - 0.5) * CLIMATE.moistureVariation - CLIMATE.moistureEvaporation, 0, 100);
      cell.fertility = clamp(cell.fertility + PLANTS.fertilityRecovery * (cell.moisture / 100) - (cell.hazard === 'fire' ? 0.015 : 0) - (cell.hazard === 'flood' ? 0.005 : 0), 0.05, 1);
      const growth = cell.fertility * weather.plant * (CLIMATE.plantMoistureBase + cell.moisture / 100) * TERRAIN[cell.terrain].plantGrowth;
      cell.plants = clamp(cell.plants + growth - (cell.hazard === 'fire' ? EVENTS.fire.plantLossPerMonth : 0), 0, PLANTS.maximumBiomass * cell.fertility);
      const plantShare = cell.plants / Math.max(1, PLANTS.maximumBiomass * cell.fertility);
      const oldBerries = cell.berries;
      cell.berries = clamp(cell.berries + PLANTS.berryGrowth * cell.fertility * weather.plant * plantShare - (cell.hazard === 'fire' ? 3 : 0), 0, PLANTS.berryCapacity * cell.fertility * plantShare);
      if (cell.berries > oldBerries + 0.05) cell.lastBerryGrowthMonth = this.month;
      cell.thatch = clamp(cell.thatch + PLANTS.thatchGrowth * cell.fertility * weather.plant * plantShare - (cell.hazard === 'fire' ? 3 : 0), 0, PLANTS.thatchCapacity * cell.fertility * plantShare);
      if (cell.tree) {
        cell.tree.age++;
        if (cell.moisture < TREE.moistureMinimum) cell.tree.health -= TREE.droughtHealthDamage;
        else cell.tree.health = clamp(cell.tree.health + TREE.monthlyHealing, 0, TREE.maxHealth);
        if (cell.hazard === 'fire') cell.tree.health -= TREE.fireHealthDamage;
        if (cell.tree.age > TREE.maxAge) cell.tree.health -= TREE.oldAgeDamage;
        cell.tree.size = clamp(cell.tree.size + TREE.growSizePerMonth * weather.plant * Math.min(1, cell.moisture / TREE.moistureIdeal), 0, TREE.maximumSize);
        if (cell.tree.health <= 0) cell.tree = null;
      } else if (TERRAIN[cell.terrain].canPlantTree && cell.moisture >= TREE.moistureMinimum && this.rand() < TREE.naturalSeedChance) {
        const neighbors = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => (this.getCell(cell.x + dx, cell.y + dy)?.tree?.age ?? 0) >= TREE.matureAge);
        if (neighbors) cell.tree = this.createTree();
      }
      if (cell.hazardMonths > 0) { cell.hazardMonths--; if (!cell.hazardMonths) cell.hazard = null; }
    }
  },

  trigger(type, at = null) {
    if (!EVENTS[type]) throw new Error(`Unknown event: ${type}`);
    const spot = at && this.isLand(at.x, at.y) ? this.getCell(at.x, at.y) : this.randomLand();
    if (type === 'drought' || type === 'storm') {
      this.forcedWeather = type; this.forcedMonths = EVENTS[type].durationMonths;
      this.weather = type;
      this.log(`${EVENTS[type].name}降臨，將持續 ${this.forcedMonths} 個月。`, 'disaster');
      return;
    }
    if (type === 'dinosaur') {
      for (let i = 0; i < EVENTS.dinosaur.count; i++) this.animals.push(this.makeAnimal('dinosaur', spot.x, spot.y, EVENTS.dinosaur.initialAge, i % 2 ? 'f' : 'm'));
      this.log(`兩隻恐龍出現在島上 (${spot.x}, ${spot.y})！牠們會獵食其他動物。`, 'disaster');
      return;
    }
    if (type === 'plague') {
      let infected = 0;
      for (const p of this.people) if (distance(p, spot) < EVENTS.plague.radius && this.rand() < EVENTS.plague.infectionChance) { p.disease = EVENTS.plague.durationMin + Math.floor(this.rand() * EVENTS.plague.durationRandom); infected++; }
      if (!infected && this.people.length) { this.people[0].disease = EVENTS.plague.durationMin; infected = 1; }
      this.log(`瘟疫從島上蔓延，${infected} 名村民出現症狀。`, 'disaster');
      return;
    }
    const radius = EVENTS[type].radius;
    for (const cell of this.landCells()) {
      if (distance(cell, spot) > radius) continue;
      const strength = 1 - distance(cell, spot) / (radius + 1);
      if (type === 'meteor') { cell.plants *= 1 - strength; cell.berries *= 1 - strength; cell.thatch *= 1 - strength; cell.fertility = Math.max(0.05, cell.fertility - 0.35 * strength); if (distance(cell, spot) <= 1) { cell.terrain = 'hill'; cell.stoneDeposit += Math.round(12 * strength); } if (cell.tree) cell.tree.health -= EVENTS.meteor.animalDamage * strength; cell.hazard = 'crater'; cell.hazardMonths = EVENTS.meteor.hazardMonths; }
      if (type === 'fire') { cell.plants *= EVENTS.fire.plantsMultiplier; cell.berries *= EVENTS.fire.plantsMultiplier; cell.thatch *= EVENTS.fire.plantsMultiplier; cell.fertility = Math.max(0.05, cell.fertility - 0.08 * strength); if (cell.tree) cell.tree.health -= TREE.fireHealthDamage; cell.hazard = 'fire'; cell.hazardMonths = EVENTS.fire.hazardMonths; }
      if (type === 'flood') { cell.moisture = 100; cell.plants *= EVENTS.flood.plantsMultiplier; cell.berries *= EVENTS.flood.plantsMultiplier; cell.thatch *= EVENTS.flood.plantsMultiplier; cell.fertility = Math.max(0.05, cell.fertility - 0.025 * strength); cell.hazard = 'flood'; cell.hazardMonths = EVENTS.flood.hazardMonths; }
    }
    if (type === 'meteor') {
      this.markTopologyChanged();
      for (const p of this.people) if (distance(p, spot) <= radius) { const damage = EVENTS.meteor.humanDamage * (1 - distance(p, spot) / (radius + 1)); p.health -= damage; p.injury += damage * ANIMAL.preyWoundFraction; }
      for (const a of this.animals) if (distance(a, spot) <= radius) { const damage = EVENTS.meteor.animalDamage * (1 - distance(a, spot) / (radius + 1)); a.health -= damage; a.injury += damage * ANIMAL.preyWoundFraction; }
      for (const house of this.village.houses) if (distance(house, spot) <= radius) house.health -= EVENTS.meteor.houseDamage * (1 - distance(house, spot) / (radius + 1));
      for (const pen of this.village.enclosures) if (distance(pen, spot) <= radius) pen.health -= EVENTS.meteor.houseDamage * (1 - distance(pen, spot) / (radius + 1));
      this.updatePens();
    }
    this.log(`${EVENTS[type].name}發生在 (${spot.x}, ${spot.y})。附近生命與植被受到衝擊。`, 'disaster');
  }
};
