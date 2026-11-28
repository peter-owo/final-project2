import { WORLD, TERRAIN, VILLAGE, LIFE, HUMAN, ANIMAL, SPECIES, WEATHER, CLIMATE, PLANTS, TREE, EVENTS, ACTIONS, TECHNOLOGY, FOOD, STORAGE, HOUSE } from './rules/index.js';
export const WIDTH = WORLD.width;
export const HEIGHT = WORLD.height;
export { SPECIES };
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const distance = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);

export class World {
  constructor(seed = Date.now()) {
    this.seed = seed >>> 0;
    this.randomState = this.seed || 1;
    this.month = 0;
    this.id = 0;
    this.weather = 'clear';
    this.forcedWeather = null;
    this.forcedMonths = 0;
    this.people = [];
    this.animals = [];
    this.logs = [];
    this.history = [];
    this.monthlyRecords = [];
    this.foodWasteThisMonth = 0;
    this.mealsThisMonth = 0;
    this.nutritionEatenThisMonth = 0;
    this.peopleBornThisMonth = 0;
    this.peopleDiedThisMonth = 0;
    this.animalBirthsThisMonth = Object.fromEntries(Object.keys(SPECIES).map(species => [species, 0]));
    this.animalDeathsThisMonth = Object.fromEntries(Object.keys(SPECIES).map(species => [species, 0]));
    this.lastShortageLog = -100;
    this.births = 0;
    this.deaths = 0;
    this.farmWorkersThisMonth = 0;
    this.huntWorkersThisMonth = 0;
    this.extinct = new Set();
    this.technology = { fire: false, tools: false, farming: false };
    this.cells = Array.from({ length: HEIGHT }, (_, y) => Array.from({ length: WIDTH }, (_, x) => this.makeCell(x, y)));
    this.seedLife();
    this.log('第一批人來到島上。森林與草地已有野生動物。', 'origin');
    this.record();
    this.recordMonth();
  }

  rand() {
    this.randomState = (Math.imul(1664525, this.randomState) + 1013904223) >>> 0;
    return this.randomState / 4294967296;
  }

  makeCell(x, y) {
    const nx = (x - WIDTH / 2) / (WIDTH * 0.45);
    const ny = (y - HEIGHT / 2) / (HEIGHT * 0.46);
    const wave = Math.sin(x * 0.52) * 0.055 + Math.cos(y * 0.71) * 0.045 + (this.rand() - 0.5) * 0.11;
    const radius = Math.sqrt(nx * nx + ny * ny) + wave;
    let terrain = 'water';
    if (radius < 1.02) terrain = 'sand';
    if (radius < 0.88) terrain = 'grass';
    if (radius < 0.69 && this.rand() < 0.48) terrain = 'forest';
    if (radius < 0.5 && this.rand() < 0.20) terrain = 'hill';
    const fertility = TERRAIN[terrain].fertility;
    const hasTree = terrain === 'forest' ? this.rand() < TREE.initialChanceInForest : terrain === 'grass' && this.rand() < TREE.initialChanceInGrass;
    return { x, y, terrain, fertility, plants: terrain === 'water' ? 0 : Math.round((PLANTS.initialMin + this.rand() * PLANTS.initialRandom) * fertility), moisture: terrain === 'water' ? 100 : CLIMATE.initialMoistureMin + this.rand() * CLIMATE.initialMoistureRandom, tree: hasTree ? this.createTree(TREE.initialAgeMin + Math.floor(this.rand() * TREE.initialAgeRandom)) : null, hazard: null, hazardMonths: 0, settlement: 0 };
  }

  createTree(age = 0) {
    return { age, health: TREE.maxHealth, size: clamp(TREE.plantSize + age * TREE.growSizePerMonth, TREE.plantSize, TREE.maximumSize) };
  }

  getCell(x, y) { return this.cells[y]?.[x] ?? null; }
  isLand(x, y) { const cell = this.getCell(x, y); return !!cell && cell.terrain !== 'water'; }
  landCells() { return this.cells.flat().filter(c => c.terrain !== 'water'); }
  randomLand(predicate = () => true) {
    const cells = this.landCells().filter(predicate);
    return cells.length ? cells[Math.floor(this.rand() * cells.length)] : null;
  }

  seedLife() {
    const center = this.randomLand(c => c.terrain === 'grass' && distance(c, { x: WIDTH / 2, y: HEIGHT / 2 }) < 8) || this.randomLand();
    center.settlement = 1;
    this.village = { x: center.x, y: center.y, storage: [], houses: [], wood: VILLAGE.initialWood, stone: VILLAGE.initialStone, seeds: VILLAGE.initialSeeds, farmPlots: 0, soil: 85 };
    for (let i = 0; i < VILLAGE.initialShelters; i++) {
      const site = this.findHouseSite();
      this.village.houses.push({ x: site.x, y: site.y, health: HOUSE.maximumHealth, age: 0 });
      site.tree = null;
    }
    this.storeFood('berries', STORAGE.initialBerries);
    this.storeFood('meat', STORAGE.initialMeat);
    for (let i = 0; i < WORLD.initialPeople; i++) {
      const spot = this.nearestLand(center.x + Math.floor(this.rand() * 7) - 3, center.y + Math.floor(this.rand() * 7) - 3);
      this.people.push(this.makePerson(spot.x, spot.y, (WORLD.initialHumanAgeYearsMin + Math.floor(this.rand() * WORLD.initialHumanAgeYearsRandom)) * WORLD.monthsPerYear, i % 2 ? 'f' : 'm'));
    }
    for (const [species, config] of Object.entries(SPECIES)) {
      let anchor = this.randomLand(c => c.terrain === 'grass' || c.terrain === 'forest');
      for (let i = 0; i < config.initial; i++) {
        if (i && i % (species === 'wolf' ? WORLD.wolfPackSize : WORLD.animalHabitatGroupSize) === 0) anchor = this.randomLand(c => c.terrain === 'grass' || c.terrain === 'forest');
        const spot = this.nearestLand(anchor.x + Math.floor(this.rand() * 5) - 2, anchor.y + Math.floor(this.rand() * 5) - 2);
        this.animals.push(this.makeAnimal(species, spot.x, spot.y, config.maturity + Math.floor(this.rand() * WORLD.initialAnimalAgeMonthsRandom), i % 2 ? 'f' : 'm'));
      }
    }
  }

  makePerson(x, y, age = 0, sex = this.rand() < 0.5 ? 'f' : 'm') {
    return { id: ++this.id, x, y, age, sex, hunger: HUMAN.initialHungerMin + this.rand() * HUMAN.initialHungerRandom, health: HUMAN.initialHealth, injury: 0, disease: 0, pregnant: 0, cooldown: 0, task: '探索' };
  }
  makeAnimal(species, x, y, age = 0, sex = this.rand() < 0.5 ? 'f' : 'm') {
    return { id: ++this.id, species, x, y, age, sex, hunger: ANIMAL.initialHungerMin + this.rand() * ANIMAL.initialHungerRandom, health: LIFE.maximumHealth, injury: 0, pregnant: 0, cooldown: 0 };
  }
  nearestLand(x, y) {
    if (this.isLand(x, y)) return this.getCell(x, y);
    const sorted = this.landCells().sort((a, b) => distance(a, { x, y }) - distance(b, { x, y }));
    return sorted[0];
  }
  moveToward(agent, target, chance = 0.86) {
    if (!target || this.rand() > chance) return;
    const viable = [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([dx, dy]) => this.isLand(agent.x + dx, agent.y + dy));
    viable.sort((a, b) => distance({ x: agent.x + a[0], y: agent.y + a[1] }, target) - distance({ x: agent.x + b[0], y: agent.y + b[1] }, target));
    const choice = viable[0];
    if (choice && (distance({ x: agent.x + choice[0], y: agent.y + choice[1] }, target) < distance(agent, target) || this.rand() < 0.25)) {
      agent.x += choice[0]; agent.y += choice[1];
    }
  }
  wander(agent) {
    const options = [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]].filter(([dx, dy]) => this.isLand(agent.x + dx, agent.y + dy));
    const [dx, dy] = options[Math.floor(this.rand() * options.length)];
    agent.x += dx; agent.y += dy;
  }
  flee(agent, threat) {
    const options = [[1, 0], [-1, 0], [0, 1], [0, -1]]
      .map(([dx, dy]) => this.getCell(agent.x + dx, agent.y + dy))
      .filter(cell => cell && cell.terrain !== 'water' && cell.hazard !== 'fire');
    options.sort((a, b) => distance(b, threat) - distance(a, threat));
    if (options.length && distance(options[0], threat) > distance(agent, threat)) {
      agent.x = options[0].x; agent.y = options[0].y;
    }
  }
  nearby(list, agent, radius, predicate = () => true) {
    return list.filter(item => item.id !== agent.id && distance(item, agent) <= radius && predicate(item));
  }
  log(message, type = 'normal') {
    this.logs.unshift({ month: this.month, message, type });
  }

  findHouseSite() {
    const center = this.village;
    const sites = this.landCells().filter(cell => (cell.terrain === 'grass' || cell.terrain === 'forest') && distance(cell, center) > 0 && distance(cell, center) <= HOUSE.siteRadius && !this.village.houses.some(house => house.x === cell.x && house.y === cell.y) && !cell.hazard);
    sites.sort((a, b) => distance(a, center) - distance(b, center));
    return sites.length ? sites[Math.floor(this.rand() * Math.min(sites.length, 12))] : null;
  }

  storageCapacity() { return this.village.houses.length * STORAGE.capacityPerHouse; }
  totalFood() { return this.village.storage.reduce((sum, batch) => sum + batch.amount, 0); }
  foodByType() { return Object.fromEntries(Object.keys(FOOD).map(type => [type, this.village.storage.filter(batch => batch.type === type).reduce((sum, batch) => sum + batch.amount, 0)])); }
  foodFreshness() { return Object.fromEntries(Object.keys(FOOD).map(type => { const batches = this.village.storage.filter(batch => batch.type === type); const amount = batches.reduce((sum, batch) => sum + batch.amount, 0); return [type, amount ? Math.round(batches.reduce((sum, batch) => sum + batch.amount * batch.quality, 0) / amount) : 0]; })); }
  storedNutrition() { return this.village.storage.reduce((sum, batch) => sum + batch.amount * FOOD[batch.type].nutrition * (0.5 + batch.quality / 200), 0); }
  nearestHouse(agent) { return this.village.houses.reduce((best, house) => !best || distance(agent, house) < distance(agent, best) ? house : best, null); }

  storeFood(type, amount) {
    if (!FOOD[type] || amount <= 0) return 0;
    const stored = Math.min(amount, Math.max(0, this.storageCapacity() - this.totalFood()));
    this.foodWasteThisMonth += amount - stored;
    if (stored <= 0) return 0;
    const current = this.village.storage.find(batch => batch.type === type && batch.month === this.month && batch.quality === 100);
    if (current) current.amount += stored;
    else this.village.storage.push({ type, amount: stored, quality: 100, month: this.month });
    return stored;
  }

  eatStoredFood(person) {
    const house = this.nearestHouse(person);
    if (!house || distance(person, house) > ACTIONS.eatStoredFood.houseReach || this.totalFood() <= 0) return 0;
    let remaining = STORAGE.maximumUnitsPerMeal;
    let nourishment = 0;
    this.village.storage.sort((a, b) => FOOD[b.type].nutrition * b.quality - FOOD[a.type].nutrition * a.quality);
    for (const batch of this.village.storage) {
      if (person.hunger <= STORAGE.mealTargetHunger || remaining <= 0) break;
      const nutrition = FOOD[batch.type].nutrition * (0.5 + batch.quality / 200);
      const eaten = Math.min(batch.amount, remaining, (person.hunger - STORAGE.mealTargetHunger) / nutrition);
      batch.amount -= eaten;
      remaining -= eaten;
      nourishment += eaten * nutrition;
      person.hunger -= eaten * nutrition;
    }
    this.village.storage = this.village.storage.filter(batch => batch.amount > 0.0001);
    if (nourishment > 0) { this.mealsThisMonth++; this.nutritionEatenThisMonth += nourishment; person.task = '在房子進食'; }
    return nourishment;
  }

  updateStorage() {
    const temperature = WEATHER[this.weather].temperature + CLIMATE.seasonTemperatureOffset[this.season];
    const climate = temperature >= STORAGE.hotTemperature ? STORAGE.warmSpoilageMultiplier : temperature <= STORAGE.coldTemperature ? STORAGE.coldSpoilageMultiplier : 1;
    for (const batch of this.village.storage) {
      const smoking = batch.type === 'meat' && this.technology.fire ? STORAGE.smokedMeatMultiplier : 1;
      batch.quality -= FOOD[batch.type].freshnessLossPerMonth * climate * smoking;
      if (batch.quality <= STORAGE.discardBelowFreshness) { this.foodWasteThisMonth += batch.amount; batch.amount = 0; }
    }
    this.village.storage = this.village.storage.filter(batch => batch.amount > 0.0001);
    this.enforceStorageCapacity();
  }

  enforceStorageCapacity() {
    let excess = Math.max(0, this.totalFood() - this.storageCapacity());
    if (!excess) return;
    this.village.storage.sort((a, b) => a.quality - b.quality);
    for (const batch of this.village.storage) {
      const discarded = Math.min(batch.amount, excess);
      batch.amount -= discarded;
      excess -= discarded;
      this.foodWasteThisMonth += discarded;
      if (excess <= 0) break;
    }
    this.village.storage = this.village.storage.filter(batch => batch.amount > 0.0001);
  }

  updateHouses() {
    const before = this.village.houses.length;
    for (const house of this.village.houses) {
      house.age++;
      house.health -= HOUSE.monthlyWear;
      const hazard = this.getCell(house.x, house.y)?.hazard;
      if (hazard === 'fire') house.health -= HOUSE.fireDamagePerMonth;
      if (hazard === 'flood') house.health -= HOUSE.floodDamagePerMonth;
    }
    this.village.houses = this.village.houses.filter(house => house.health > 0);
    if (before > this.village.houses.length) this.log(`${before - this.village.houses.length} 間房子倒塌，倉庫容量下降。`, 'loss');
    this.enforceStorageCapacity();
  }
  population(species) { return species === 'human' ? this.people.length : this.animals.filter(a => a.species === species).length; }
  get year() { return Math.floor(this.month / WORLD.monthsPerYear) + 1; }
  get season() { return ['春', '夏', '秋', '冬'][Math.floor((this.month % WORLD.monthsPerYear) / (WORLD.monthsPerYear / 4))]; }

  chooseWeather() {
    if (this.forcedMonths > 0) { this.weather = this.forcedWeather; this.forcedMonths--; return; }
    const roll = this.rand();
    const winter = this.season === '冬';
    const chances = CLIMATE.weatherChance;
    const cold = winter ? chances.winterCold : chances.normalCold;
    this.weather = roll < cold ? 'cold' : roll < cold + chances.storm ? 'storm' : roll < cold + chances.storm + chances.rain ? 'rain' : roll < cold + chances.storm + chances.rain + chances.drought ? 'drought' : 'clear';
  }

  updateLand() {
    const weather = WEATHER[this.weather];
    for (const cell of this.landCells()) {
      cell.moisture = clamp(cell.moisture + weather.water + (this.rand() - 0.5) * CLIMATE.moistureVariation - CLIMATE.moistureEvaporation, 0, 100);
      const growth = cell.fertility * weather.plant * (CLIMATE.plantMoistureBase + cell.moisture / 100) * TERRAIN[cell.terrain].plantGrowth;
      cell.plants = clamp(cell.plants + growth - (cell.hazard === 'fire' ? EVENTS.fire.plantLossPerMonth : 0), 0, PLANTS.maximumBiomass * cell.fertility);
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
  }

  chopTree(person, cell) {
    if (!cell?.tree || cell.tree.size < TREE.minimumChopSize || person.hunger >= ACTIONS.chopTree.maximumWorkerHunger) return false;
    person.hunger = clamp(person.hunger + ACTIONS.chopTree.hungerCost, 0, LIFE.maximumHunger);
    cell.tree.health -= ACTIONS.chopTree.treeDamage;
    this.village.wood += Math.floor(ACTIONS.chopTree.woodPerAction + cell.tree.size * TREE.woodPerSize);
    if (this.rand() < ACTIONS.chopTree.seedChance) this.village.seeds++;
    if (cell.tree.health <= 0) cell.tree = null;
    person.task = '砍樹';
    return true;
  }

  plantTree(person, cell) {
    if (!cell || cell.tree || !TERRAIN[cell.terrain].canPlantTree || cell.moisture < TREE.moistureMinimum || this.village.seeds < ACTIONS.plantTree.seedCost || person.hunger >= ACTIONS.plantTree.maximumWorkerHunger) return false;
    person.hunger = clamp(person.hunger + ACTIONS.plantTree.hungerCost, 0, LIFE.maximumHunger);
    this.village.seeds -= ACTIONS.plantTree.seedCost;
    cell.tree = this.createTree();
    person.task = '種樹';
    return true;
  }

  hunt(person, prey) {
    if (!prey || prey.health <= 0 || distance(person, prey) > ACTIONS.hunt.searchRadius || person.hunger >= ACTIONS.hunt.maximumHunterHunger) return false;
    person.hunger = clamp(person.hunger + ACTIONS.hunt.hungerCost, 0, LIFE.maximumHunger);
    if (this.rand() < (this.technology.tools ? ACTIONS.hunt.chanceWithTools : ACTIONS.hunt.chanceWithoutTools)) {
      prey.health -= ACTIONS.hunt.damage;
      prey.injury += ACTIONS.hunt.damage * ANIMAL.preyWoundFraction;
      if (prey.health <= 0) this.storeFood('meat', ACTIONS.hunt.meatOnKill);
    }
    if (this.rand() < ACTIONS.hunt.injuryChance) { person.health -= ACTIONS.hunt.injuryDamage; person.injury += ACTIONS.hunt.injuryDamage; }
    person.task = '狩獵';
    return true;
  }

  farm(person) {
    if (!this.technology.farming || this.farmWorkersThisMonth >= this.village.farmPlots || distance(person, this.village) > ACTIONS.farm.workRadius || person.hunger >= ACTIONS.farm.maximumWorkerHunger) return false;
    const farmCell = this.getCell(this.village.x, this.village.y);
    const harvest = ACTIONS.farm.grainPerWorker * WEATHER[this.weather].plant * (ACTIONS.farm.harvestMoistureBase + farmCell.moisture / 100) * (this.village.soil / 100);
    this.storeFood('grain', harvest);
    this.village.soil = Math.max(0, this.village.soil - ACTIONS.farm.soilUsePerWorker);
    this.farmWorkersThisMonth++;
    person.hunger = clamp(person.hunger + ACTIONS.farm.hungerCost, 0, LIFE.maximumHunger);
    person.task = '耕作';
    return true;
  }

  buildShelter(person) {
    const needed = this.village.houses.length * VILLAGE.buildWhenPeoplePerShelter < this.people.length + VILLAGE.buildWhenPeoplePerShelter;
    const site = this.findHouseSite();
    if (!site || !needed || this.village.wood < VILLAGE.buildWoodThreshold || person.hunger >= ACTIONS.buildShelter.maximumWorkerHunger || distance(person, this.village) > ACTIONS.buildShelter.workRadius) return false;
    this.village.wood -= VILLAGE.buildWood;
    this.village.houses.push({ x: site.x, y: site.y, health: HOUSE.maximumHealth, age: 0 });
    site.tree = null;
    person.hunger = clamp(person.hunger + ACTIONS.buildShelter.hungerCost, 0, LIFE.maximumHunger);
    person.task = '建造住處';
    this.log(`村民在 (${site.x}, ${site.y}) 建造住處，倉庫容量增加。`, 'normal');
    return true;
  }

  repairHouse(person) {
    const house = this.village.houses.find(h => h.health < HOUSE.repairBelowHealth && distance(person, h) <= ACTIONS.buildShelter.workRadius);
    if (!house || this.village.wood < HOUSE.repairWood || person.hunger >= ACTIONS.buildShelter.maximumWorkerHunger) return false;
    this.village.wood -= HOUSE.repairWood;
    house.health = Math.min(HOUSE.maximumHealth, house.health + HOUSE.repairHealth);
    person.hunger = clamp(person.hunger + HOUSE.repairHunger, 0, LIFE.maximumHunger);
    person.task = '修理房子';
    this.log(`村民修理了 (${house.x}, ${house.y}) 的房子。`, 'normal');
    return true;
  }

  openFarmPlot(person) {
    const needed = this.technology.farming && this.village.farmPlots * VILLAGE.peoplePerFarmPlot < this.people.length;
    if (!needed || this.village.wood < VILLAGE.farmPlotWoodCost || this.village.seeds < VILLAGE.farmPlotSeedCost || person.hunger >= ACTIONS.openFarmPlot.maximumWorkerHunger || distance(person, this.village) > ACTIONS.openFarmPlot.workRadius) return false;
    this.village.wood -= VILLAGE.farmPlotWoodCost;
    this.village.seeds -= VILLAGE.farmPlotSeedCost;
    this.village.farmPlots++;
    person.hunger = clamp(person.hunger + ACTIONS.openFarmPlot.hungerCost, 0, LIFE.maximumHunger);
    person.task = '開闢農田';
    this.log('村民開闢一塊新農田。', 'normal');
    return true;
  }

  updatePeople() {
    const newborn = [];
    const people = this.people;
    for (const person of people) {
      person.age++;
      person.cooldown = Math.max(0, person.cooldown - 1);
      person.hunger = clamp(person.hunger + HUMAN.monthlyHunger + (this.weather === 'cold' ? HUMAN.coldExtraHunger : 0), 0, LIFE.maximumHunger);
      if (person.disease > 0) { person.disease--; person.health -= LIFE.diseaseDamageMin + this.rand() * LIFE.diseaseDamageRandom; person.task = '生病'; }
      if (person.injury > 0) { person.health -= person.injury * LIFE.woundDamagePerPoint; person.injury = Math.max(0, person.injury - LIFE.woundHealingPerMonth); }
      const temperature = WEATHER[this.weather].temperature + CLIMATE.seasonTemperatureOffset[this.season];
      if (temperature < CLIMATE.safeTemperatureMin && !(this.technology.fire && distance(person, this.village) <= HUMAN.shelterWarmthRadius)) person.health -= CLIMATE.coldHealthDamage;
      if (temperature > CLIMATE.safeTemperatureMax) person.health -= CLIMATE.heatHealthDamage;
      const cell = this.getCell(person.x, person.y);
      const dinosaur = this.nearby(this.animals, person, HUMAN.dinosaurFleeRadius, a => a.species === 'dinosaur')[0];
      const house = this.nearestHouse(person);
      const lowNutrition = this.storedNutrition() < people.length * STORAGE.shortageNutritionPerPerson;
      const huntTarget = lowNutrition ? this.nearby(this.animals, person, ACTIONS.hunt.scoutRadius, a => (a.species === 'deer' || a.species === 'boar') && a.health > 0).sort((a, b) => distance(a, person) - distance(b, person))[0] : null;
      if (cell.hazard === 'fire') { person.health -= EVENTS.fire.humanDamagePerMonth; person.injury += 8; person.task = '逃離野火'; this.flee(person, cell); }
      else if (cell.hazard === 'flood') { person.health -= EVENTS.flood.humanDamagePerMonth; person.task = '躲避洪水'; this.moveToward(person, this.village, 1); }
      else if (dinosaur) { this.flee(person, dinosaur); person.hunger += ACTIONS.walk.hungerCost; person.task = '逃離恐龍'; }
      else if (person.health < ACTIONS.rest.whenHealthBelow && person.hunger < ACTIONS.rest.maximumHunger) { person.health += ACTIONS.rest.healthRecovery; person.task = '休養'; }
      else if (this.technology.farming && this.farmWorkersThisMonth < this.village.farmPlots && this.totalFood() < this.storageCapacity() * 0.8 && distance(person, this.village) <= ACTIONS.farm.workRadius && person.hunger < ACTIONS.farm.maximumWorkerHunger) {
        this.farm(person);
      }
      else if (person.hunger > ACTIONS.eatStoredFood.seekWhenHungerAbove && house && this.storedNutrition() >= STORAGE.minimumMealNutrition && distance(person, house) <= ACTIONS.eatStoredFood.houseReach) {
        this.eatStoredFood(person);
      } else if (person.hunger > ACTIONS.eatStoredFood.seekWhenHungerAbove && house && this.storedNutrition() >= STORAGE.minimumMealNutrition) {
        this.moveToward(person, house, 1); person.hunger += ACTIONS.walk.hungerCost; person.task = '前往房子進食';
      } else if (huntTarget && this.huntWorkersThisMonth < Math.max(ACTIONS.hunt.minimumHunters, Math.ceil(people.length * ACTIONS.hunt.hunterFraction)) && person.hunger < ACTIONS.hunt.maximumHunterHunger) {
        this.huntWorkersThisMonth++;
        if (distance(person, huntTarget) <= ACTIONS.hunt.searchRadius) this.hunt(person, huntTarget);
        else { for (let i = 0; i < ACTIONS.hunt.trackingSteps; i++) this.moveToward(person, huntTarget, 1); person.hunger += ACTIONS.walk.hungerCost * ACTIONS.hunt.trackingSteps; person.task = '追蹤獵物'; }
      } else if (this.village.wood >= HOUSE.repairWood && this.rand() < HOUSE.repairSelectionChance && this.repairHouse(person)) {
        // Damaged buildings are repaired before new construction.
      } else if (this.village.wood >= VILLAGE.buildWoodThreshold && person.hunger < ACTIONS.buildShelter.maximumWorkerHunger && this.rand() < ACTIONS.buildShelter.selectionChance && this.buildShelter(person)) {
        // The action method checks housing demand and location.
      } else if (this.technology.farming && person.hunger < ACTIONS.openFarmPlot.maximumWorkerHunger && this.rand() < ACTIONS.openFarmPlot.selectionChance && this.openFarmPlot(person)) {
        // Additional fields need both materials and a local worker.
      } else if (this.technology.fire && !this.technology.tools && this.village.stone < TECHNOLOGY.tools.stoneNeeded && person.hunger < ACTIONS.gatherStone.maximumWorkerHunger && this.rand() < ACTIONS.gatherStone.dedicatedWorkerChance) {
        if (cell.terrain === 'hill') {
          this.village.stone += ACTIONS.gatherStone.stonePerAction;
          person.hunger += ACTIONS.gatherStone.hungerCost;
          person.task = '採石';
        } else {
          const hill = this.landCells().filter(c => c.terrain === 'hill').sort((a, b) => distance(a, person) - distance(b, person))[0];
          if (hill) this.moveToward(person, hill, 1);
          person.hunger += ACTIONS.walk.hungerCost;
          person.task = '尋找石材';
        }
      } else if (cell.tree && cell.tree.size >= TREE.minimumChopSize && this.village.wood < ACTIONS.chopTree.woodBelow && person.hunger < ACTIONS.chopTree.maximumWorkerHunger && this.rand() < ACTIONS.chopTree.selectionChance) {
        this.chopTree(person, cell);
      } else if (!cell.tree && TERRAIN[cell.terrain].canPlantTree && cell.moisture >= TREE.moistureMinimum && this.village.seeds >= ACTIONS.plantTree.minimumVillageSeeds && person.hunger < ACTIONS.plantTree.maximumWorkerHunger && this.rand() < ACTIONS.plantTree.selectionChance) {
        this.plantTree(person, cell);
      } else if (cell.plants > PLANTS.minimumForage) {
        const gathered = Math.min(cell.plants, ACTIONS.forage.plantTake + (this.technology.tools ? ACTIONS.forage.toolBonus : 0));
        cell.plants -= gathered;
        person.hunger += ACTIONS.forage.hungerCost;
        this.storeFood('berries', gathered * ACTIONS.forage.berriesPerPlant);
        person.task = '採集食物';
        if (cell.tree && cell.tree.age >= TREE.matureAge && this.rand() < TREE.seedDropChance) this.village.seeds++;
        if (cell.terrain === 'hill' && this.rand() < ACTIONS.gatherStone.selectionChance) { this.village.stone += ACTIONS.gatherStone.stonePerAction; person.hunger += ACTIONS.gatherStone.hungerCost; }
        if (this.rand() < ACTIONS.forage.wanderChance) {
          if (distance(person, this.village) > HUMAN.homeRadius && this.rand() < HUMAN.returnHomeChance) this.moveToward(person, this.village, 1);
          else this.wander(person);
          person.hunger += ACTIONS.walk.hungerCost;
        }
      } else {
        const foodCell = this.landCells().filter(c => distance(c, person) <= PLANTS.searchRadius && c.plants > PLANTS.minimumSearch).sort((a, b) => b.plants - a.plants)[0];
        if (foodCell) { this.moveToward(person, foodCell); person.task = '尋找食物'; }
        else { this.wander(person); person.task = '探索'; }
        person.hunger += ACTIONS.walk.hungerCost;
      }
      person.hunger = clamp(person.hunger, 0, LIFE.maximumHunger);
      if (person.hunger >= LIFE.starvationAt) person.health -= LIFE.starvationDamage;
      else if (person.hunger < LIFE.healthyHungerBelow && person.disease === 0) person.health = clamp(person.health + LIFE.monthlyHealing, 0, LIFE.maximumHealth);
      if (person.age > HUMAN.oldAgeStarts) person.health -= LIFE.oldAgeDamage + (person.age - HUMAN.oldAgeStarts) * HUMAN.oldAgeDamageGrowth;
      if (person.health <= 0) continue;
      if (person.pregnant > 0 && --person.pregnant === 0) {
        newborn.push(this.makePerson(person.x, person.y));
        person.cooldown = HUMAN.recoveryMonths;
        this.births++;
      }
      if (person.sex === 'f' && person.age >= HUMAN.fertilityAgeMin && person.age < HUMAN.fertilityAgeMax && person.hunger < HUMAN.fertilityHungerBelow && person.health > HUMAN.fertilityHealthAbove && !person.pregnant && !person.cooldown && people.length < WORLD.maximumPeople) {
        const mates = this.nearby(people, person, HUMAN.mateRadius, p => p.sex === 'm' && p.age >= HUMAN.fertilityAgeMin && p.hunger < HUMAN.mateHungerBelow && p.health > HUMAN.mateHealthAbove);
        const supported = this.storedNutrition() > people.length * HUMAN.foodReserveNutritionPerPerson && this.village.houses.length * VILLAGE.peoplePerShelter >= people.length;
        if (mates.length && supported && this.rand() < HUMAN.pregnancyChance) { person.pregnant = HUMAN.gestationMonths; person.task = '準備迎接新生兒'; }
      }
    }
    const before = people.length;
    this.people = people.filter(p => p.health > 0);
    const died = before - this.people.length;
    this.peopleBornThisMonth = newborn.length;
    this.peopleDiedThisMonth = died;
    this.deaths += died;
    this.people.push(...newborn);
    if (newborn.length) this.log(`${newborn.length} 名新生兒誕生；村落人口來到 ${this.people.length} 人。`, 'birth');
    if (died) this.log(`${died} 名村民過世。`, 'loss');
  }

  updateAnimals() {
    const newborn = [];
    const animals = this.animals;
    const beforeCounts = Object.fromEntries(Object.keys(SPECIES).map(species => [species, this.population(species)]));
    for (const animal of animals) {
      if (animal.health <= 0) continue;
      const species = SPECIES[animal.species];
      animal.age++;
      animal.cooldown = Math.max(0, animal.cooldown - 1);
      animal.hunger = clamp(animal.hunger + species.monthlyHunger, 0, LIFE.maximumHunger);
      if (animal.injury > 0) { animal.health -= animal.injury * LIFE.woundDamagePerPoint; animal.injury = Math.max(0, animal.injury - LIFE.woundHealingPerMonth); }
      const temperature = WEATHER[this.weather].temperature + CLIMATE.seasonTemperatureOffset[this.season];
      if (temperature < species.temperatureMin || temperature > species.temperatureMax) animal.health -= ANIMAL.temperatureDamage;
      const cell = this.getCell(animal.x, animal.y);
      if (cell.hazard === 'fire') { animal.health -= EVENTS.fire.animalDamagePerMonth; animal.injury += 8; this.wander(animal); }
      else if (cell.hazard === 'flood') animal.health -= EVENTS.flood.animalDamagePerMonth;
      if (species.prey) {
        const prey = this.nearby(animals, animal, species.foodSearchRadius, a => (a.species === 'deer' || a.species === 'boar') && a.health > 0).sort((a, b) => distance(a, animal) - distance(b, animal))[0];
        if (prey) {
          this.moveToward(animal, prey); animal.hunger += ANIMAL.movementHungerCost;
          if (distance(animal, prey) <= 1 && this.rand() < species.attackChance) { prey.health -= species.attackDamage; prey.injury += species.attackDamage * ANIMAL.preyWoundFraction; animal.hunger -= ANIMAL.huntingHungerReduction; }
        } else { this.wander(animal); animal.hunger += ANIMAL.movementHungerCost; }
        if (animal.species === 'dinosaur') {
          const human = this.nearby(this.people, animal, 1)[0];
          if (human && this.rand() < species.humanAttackChance) { human.health -= species.humanAttackDamage; human.injury += species.humanAttackDamage * ANIMAL.preyWoundFraction; }
        }
      } else if (cell.plants > ANIMAL.grassFoodMinimum) {
        const eaten = Math.min(cell.plants, species.food);
        cell.plants -= eaten; animal.hunger -= eaten * ANIMAL.mealHungerReduction;
        if (this.rand() < ANIMAL.forageWanderChance) { this.wander(animal); animal.hunger += ANIMAL.movementHungerCost; }
      } else {
        const foodCell = this.landCells().filter(c => distance(c, animal) <= species.foodSearchRadius && c.plants > ANIMAL.foodSearchMinimum).sort((a, b) => b.plants - a.plants)[0];
        if (foodCell) this.moveToward(animal, foodCell); else this.wander(animal);
        animal.hunger += ANIMAL.movementHungerCost;
      }
      animal.hunger = clamp(animal.hunger, 0, LIFE.maximumHunger);
      if (animal.hunger >= LIFE.starvationAt) animal.health -= ANIMAL.starvationDamage;
      else if (animal.hunger < LIFE.healthyHungerBelow) animal.health = clamp(animal.health + ANIMAL.monthlyHealing, 0, LIFE.maximumHealth);
      if (animal.age > species.maxAge) animal.health -= ANIMAL.oldAgeDamage;
      if (animal.health <= 0) continue;
      if (animal.pregnant > 0 && --animal.pregnant === 0) {
        newborn.push(this.makeAnimal(animal.species, animal.x, animal.y));
        animal.cooldown = species.gestation + ANIMAL.recoveryExtraMonths;
      }
      const count = animals.filter(a => a.species === animal.species).length;
      if (animal.sex === 'f' && animal.age >= species.maturity && animal.hunger < ANIMAL.hungerForReproductionBelow && animal.health > ANIMAL.healthForReproductionAbove && !animal.pregnant && !animal.cooldown && count < species.maximumPopulation) {
        const mate = this.nearby(animals, animal, species.mateRadius, a => a.species === animal.species && a.sex === 'm' && a.age >= species.maturity && a.hunger < ANIMAL.mateHungerBelow && a.health > 0);
        const foodAvailable = species.prey ? animals.some(a => (a.species === 'deer' || a.species === 'boar') && a.health > 0 && distance(a, animal) <= ANIMAL.predatorPreyRadius) : cell.plants > ANIMAL.plantFoodForReproduction;
        if (mate.length && foodAvailable && this.rand() < species.birthChance) animal.pregnant = species.gestation;
      }
    }
    this.animals = animals.filter(a => a.health > 0);
    this.animals.push(...newborn);
    for (const species of Object.keys(SPECIES)) {
      const count = this.population(species);
      const births = newborn.filter(animal => animal.species === species).length;
      this.animalBirthsThisMonth[species] = births;
      this.animalDeathsThisMonth[species] = Math.max(0, beforeCounts[species] + births - count);
      if (count === 0 && !this.extinct.has(species) && (SPECIES[species].initial > 0 || this.history.some(h => h.dinosaur > 0))) {
        this.extinct.add(species); this.log(`${SPECIES[species].name}在島上絕種了。`, 'loss');
      }
      if (count > 0) this.extinct.delete(species);
    }
  }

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
    if (this.technology.fire && this.weather === 'cold') for (const p of this.people) if (distance(p, this.village) <= HUMAN.shelterWarmthRadius) p.health = clamp(p.health + HUMAN.fireHealingInCold, 0, LIFE.maximumHealth);
    this.village.soil = clamp(this.village.soil + ACTIONS.farm.soilRecoveryPerMonth, 0, 100);
  }

  spreadDisease() {
    for (const ill of this.people.filter(p => p.disease > 0)) {
      for (const person of this.nearby(this.people, ill, LIFE.diseaseSpreadRadius, p => p.disease === 0)) {
        if (this.rand() < LIFE.diseaseSpreadChance) person.disease = LIFE.diseaseDurationMin + Math.floor(this.rand() * LIFE.diseaseDurationRandom);
      }
    }
  }

  step() {
    this.month++;
    this.foodWasteThisMonth = 0;
    this.mealsThisMonth = 0;
    this.nutritionEatenThisMonth = 0;
    this.peopleBornThisMonth = 0;
    this.peopleDiedThisMonth = 0;
    this.animalBirthsThisMonth = Object.fromEntries(Object.keys(SPECIES).map(species => [species, 0]));
    this.animalDeathsThisMonth = Object.fromEntries(Object.keys(SPECIES).map(species => [species, 0]));
    const oldWeather = this.weather;
    this.chooseWeather();
    if (oldWeather !== this.weather && ['storm', 'drought', 'cold'].includes(this.weather)) this.log(`天氣轉為${WEATHER[this.weather].name}，生態環境開始改變。`, 'weather');
    this.updateLand();
    this.updateHouses();
    this.updateStorage();
    this.updateAnimals();
    this.farmWorkersThisMonth = 0;
    this.huntWorkersThisMonth = 0;
    this.updatePeople();
    this.spreadDisease();
    this.updateVillage();
    if (this.foodWasteThisMonth >= 0.5) this.log(`${this.foodWasteThisMonth.toFixed(1)} 單位食物因腐敗或倉庫不足而損失。`, 'food');
    if (this.people.length && this.storedNutrition() < this.people.length * STORAGE.shortageNutritionPerPerson && this.month - this.lastShortageLog >= STORAGE.lowFoodLogCooldownMonths) {
      this.log('村落糧食不足；村民會優先狩獵或耕作，飢餓將影響健康與繁衍。', 'food');
      this.lastShortageLog = this.month;
    }
    if (this.weather === 'storm' && this.rand() < CLIMATE.naturalFloodChanceDuringStorm) this.trigger('flood', this.randomLand(c => c.terrain === 'sand'));
    if (this.month % WORLD.historyInterval === 0) this.record();
    this.recordMonth();
    if (!this.people.length && !this.logs.some(l => l.type === 'collapse')) this.log('人類聚落消失。可以重置世界，或繼續觀察島上的生態。', 'collapse');
    return this;
  }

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
      if (type === 'meteor') { cell.plants *= 1 - strength; if (cell.tree) cell.tree.health -= EVENTS.meteor.animalDamage * strength; cell.hazard = 'crater'; cell.hazardMonths = EVENTS.meteor.hazardMonths; }
      if (type === 'fire') { cell.plants *= EVENTS.fire.plantsMultiplier; if (cell.tree) cell.tree.health -= TREE.fireHealthDamage; cell.hazard = 'fire'; cell.hazardMonths = EVENTS.fire.hazardMonths; }
      if (type === 'flood') { cell.moisture = 100; cell.plants *= EVENTS.flood.plantsMultiplier; cell.hazard = 'flood'; cell.hazardMonths = EVENTS.flood.hazardMonths; }
    }
    if (type === 'meteor') {
      for (const p of this.people) if (distance(p, spot) <= radius) { const damage = EVENTS.meteor.humanDamage * (1 - distance(p, spot) / (radius + 1)); p.health -= damage; p.injury += damage * ANIMAL.preyWoundFraction; }
      for (const a of this.animals) if (distance(a, spot) <= radius) { const damage = EVENTS.meteor.animalDamage * (1 - distance(a, spot) / (radius + 1)); a.health -= damage; a.injury += damage * ANIMAL.preyWoundFraction; }
      for (const house of this.village.houses) if (distance(house, spot) <= radius) house.health -= EVENTS.meteor.houseDamage * (1 - distance(house, spot) / (radius + 1));
    }
    this.log(`${EVENTS[type].name}發生在 (${spot.x}, ${spot.y})。附近生命與植被受到衝擊。`, 'disaster');
  }

  record() {
    this.history.push({ month: this.month, human: this.people.length, deer: this.population('deer'), boar: this.population('boar'), wolf: this.population('wolf'), dinosaur: this.population('dinosaur'), plants: Math.round(this.landCells().reduce((sum, c) => sum + c.plants, 0)) });
    this.history.length = Math.min(WORLD.historyLimit, this.history.length);
  }

  recordMonth() {
    const state = this.summary();
    this.monthlyRecords.push({ month: this.month, year: state.year, season: state.season, weather: this.weather, temperature: state.temperature, people: state.people, animals: state.animals, averageHealth: state.humanHealth, averageHunger: state.humanHunger, food: state.food, foodCapacity: state.foodCapacity, foodByType: state.foodByType, foodFreshness: state.foodFreshness, nutrition: state.nutrition, houses: state.houses, farmPlots: state.farmPlots, soil: state.soil, births: state.births, deaths: state.deaths, peopleBorn: this.peopleBornThisMonth, peopleDied: this.peopleDiedThisMonth, animalBirths: { ...this.animalBirthsThisMonth }, animalDeaths: { ...this.animalDeathsThisMonth }, meals: this.mealsThisMonth, nutritionEaten: Math.round(this.nutritionEatenThisMonth), lostFood: Number(this.foodWasteThisMonth.toFixed(2)) });
  }

  exportChronicle() {
    return { seed: this.seed, generatedMonth: this.month, events: [...this.logs].reverse(), months: [...this.monthlyRecords] };
  }

  summary() {
    const average = (list, key) => list.length ? Math.round(list.reduce((sum, item) => sum + item[key], 0) / list.length) : 0;
    return { year: this.year, season: this.season, month: this.month, weather: WEATHER[this.weather], temperature: WEATHER[this.weather].temperature + CLIMATE.seasonTemperatureOffset[this.season], people: this.people.length, humanHealth: average(this.people, 'health'), humanHunger: average(this.people, 'hunger'), animals: Object.fromEntries(Object.keys(SPECIES).map(key => [key, this.population(key)])), plants: Math.round(this.landCells().reduce((sum, c) => sum + c.plants, 0)), trees: this.landCells().filter(c => c.tree).length, food: Number(this.totalFood().toFixed(1)), foodCapacity: this.storageCapacity(), foodByType: Object.fromEntries(Object.entries(this.foodByType()).map(([type, amount]) => [type, Number(amount.toFixed(1))])), foodFreshness: this.foodFreshness(), nutrition: Math.round(this.storedNutrition()), houses: this.village.houses.length, wood: this.village.wood, seeds: this.village.seeds, farmPlots: this.village.farmPlots, soil: Math.round(this.village.soil), births: this.births, deaths: this.deaths, extinct: [...this.extinct], technology: { ...this.technology } };
  }
}
