import { ACTIONS, HUSBANDRY, LIFE, SOCIAL, SPECIES } from '../../../rules/index.js';
import { clamp, distance } from '../math.js';

export const husbandrySystem = {
  penAt(x, y) { return this.village.enclosures.find(pen => this.penCells(pen).some(cell => cell.x === x && cell.y === y)) || null; },
  penFootprint(site) { return Array.from({ length: 9 }, (_, i) => this.getCell(site.x + i % 3 - 1, site.y + Math.floor(i / 3) - 1)); },
  penCells(pen) { return (pen.cells || [{ x: pen.x, y: pen.y }]).map(position => this.getCell(position.x, position.y)).filter(Boolean); },
  enclosureOf(animal) { return this.village.enclosures.find(pen => pen.id === animal.enclosureId) || null; },
  penOccupancy(pen) { return this.animals.filter(animal => animal.enclosureId === pen.id && animal.health > 0).length; },
  penHasRoom(pen) { return pen.health > 0 && this.penOccupancy(pen) + this.animals.filter(animal => animal.ledToPenId === pen.id && animal.health > 0).length < HUSBANDRY.pen.capacity; },

  findPenSite(person = null) {
    const candidates = this.landCells().filter(cell => cell.terrain === 'grass' && !cell.hazard && !cell.tree && !cell.settlement && distance(cell, this.village) <= Math.min(HUSBANDRY.siteRadius, 5) && distance(cell, this.village) > 2 && (!person || distance(person, cell) <= 5) && this.penFootprint(cell).every(tile => tile && tile.terrain !== 'water' && !tile.hazard && !tile.settlement && !this.village.enclosures.some(pen => this.penCells(pen).some(existing => existing.x === tile.x && existing.y === tile.y)) && !this.village.penConstruction.some(site => distance(site, tile) <= 2) && !this.village.houses.some(house => house.x === tile.x && house.y === tile.y) && !this.village.construction.some(site => site.x === tile.x && site.y === tile.y) && !this.village.fields.some(field => field.x === tile.x && field.y === tile.y)));
    const nearbyPrey = cell => this.animals.filter(animal => HUSBANDRY.captureChance[animal.species] && animal.health > 0 && distance(animal, cell) <= 6).length;
    candidates.sort((a, b) => nearbyPrey(b) - nearbyPrey(a) || distance(a, this.village) - distance(b, this.village));
    return candidates[0] || null;
  },

  startPenConstruction(person) {
    if (person.age < SOCIAL.childWorkAgeMonths || person.hunger >= ACTIONS.buildShelter.maximumWorkerHunger || this.village.enclosures.length + this.village.penConstruction.length >= 2 || this.storedNutrition() < this.people.length * HUSBANDRY.penBuildFoodReserve || this.animals.filter(animal => ['deer', 'boar'].includes(animal.species) && animal.health > 0).length < HUSBANDRY.penBuildAnimalMinimum) return false;
    const site = this.findPenSite(person);
    if (!site || distance(person, site) > 5 || Object.entries(HUSBANDRY.pen.materials).some(([kind, amount]) => this.village[kind] < amount)) return false;
    for (const [kind, amount] of Object.entries(HUSBANDRY.pen.materials)) this.village[kind] -= amount;
    this.village.penConstruction.push({ id: ++this.id, x: site.x, y: site.y, progress: 0, workers: 0, managerId: person.id });
    person.hunger = clamp(person.hunger + ACTIONS.buildShelter.hungerCost, 0, LIFE.maximumHunger);
    person.task = '籌建木柵圈';
    this.log(`${person.id} 號村民在 (${site.x}, ${site.y}) 投入木頭與茅草，開始建造木柵圈。`, 'husbandry', { actorId: person.id, action: 'pen-start', x: site.x, y: site.y });
    return true;
  },

  finishPenConstruction() {
    const done = this.village.penConstruction.filter(site => site.progress >= HUSBANDRY.pen.work);
    this.village.penConstruction = this.village.penConstruction.filter(site => site.progress < HUSBANDRY.pen.work);
    for (const site of done) {
      this.village.enclosures.push({ id: site.id, x: site.x, y: site.y, entranceX: site.x, entranceY: site.y, cells: this.penFootprint(site).map(cell => ({ x: cell.x, y: cell.y })), health: HUSBANDRY.pen.health, managerId: site.managerId, builtMonth: this.month });
      this.log(`(${site.x}, ${site.y}) 的木柵圈完工，可容納 ${HUSBANDRY.pen.capacity} 隻動物。`, 'husbandry', { action: 'pen-complete', penId: site.id, x: site.x, y: site.y });
    }
  },

  updatePens() {
    for (const pen of this.village.enclosures) {
      pen.health -= HUSBANDRY.pen.wear;
      const hazards = this.penCells(pen).map(cell => cell.hazard);
      if (hazards.includes('fire')) pen.health -= 35;
      if (hazards.includes('flood')) pen.health -= 20;
      if (this.weather === 'storm') pen.health -= 2;
    }
    const destroyed = this.village.enclosures.filter(pen => pen.health <= 0);
    for (const pen of destroyed) {
      for (const animal of this.animals) if (animal.enclosureId === pen.id || animal.ledToPenId === pen.id) { animal.enclosureId = null; animal.ledToPenId = null; animal.ledById = null; }
      this.log(`${pen.id} 號木柵圈損毀，圈內動物回到野外。`, 'husbandry', { action: 'pen-destroyed', penId: pen.id });
    }
    this.village.enclosures = this.village.enclosures.filter(pen => pen.health > 0);
  },

  takeFeed(amount) {
    let remaining = amount;
    for (const batch of this.village.storage.filter(item => item.type === 'grain').sort((a, b) => a.quality - b.quality)) {
      const taken = Math.min(batch.amount, remaining);
      batch.amount -= taken;
      remaining -= taken;
      if (remaining <= 0) break;
    }
    this.village.storage = this.village.storage.filter(batch => batch.amount > 0.0001);
    return amount - remaining;
  },

  feedAnimal(person, animal) {
    const pen = this.enclosureOf(animal);
    if (!pen || distance(person, pen) > 1 || animal.lastFedMonth === this.month || this.storedNutrition() < this.people.length * HUSBANDRY.feedReservePerPerson) return false;
    if (this.foodByType().grain < HUSBANDRY.feedGrain) return false;
    const taken = this.takeFeed(HUSBANDRY.feedGrain);
    if (taken < HUSBANDRY.feedGrain - 0.0001) throw new Error('Feed reservation failed');
    animal.lastFedMonth = this.month;
    animal.hunger = clamp(animal.hunger - HUSBANDRY.feedHungerRelief, 0, LIFE.maximumHunger);
    animal.stress = Math.max(0, animal.stress - HUSBANDRY.stressRecovery);
    person.hunger = clamp(person.hunger + 1, 0, LIFE.maximumHunger);
    person.task = '餵養圈養動物';
    this.feedUsedThisMonth += taken;
    return true;
  },

  manageHusbandry(person) {
    if (person.longTask || person.plan || person.age < SOCIAL.childWorkAgeMonths) return false;
    const pens = this.village.enclosures.filter(pen => pen.health > 0);
    if (!pens.length && !this.village.penConstruction.length && this.rand() < HUSBANDRY.penBuildChance) return this.startPenConstruction(person);
    const damaged = pens.find(pen => pen.health < HUSBANDRY.pen.health * HUSBANDRY.repairBelowFraction && this.village.wood >= HUSBANDRY.repairWood);
    if (damaged) {
      if (distance(person, damaged) > 1) { this.moveToward(person, damaged, 1); person.task = '前往修理木柵圈'; return true; }
      this.village.wood -= HUSBANDRY.repairWood;
      damaged.health = Math.min(HUSBANDRY.pen.health, damaged.health + HUSBANDRY.repairHealth);
      person.hunger = clamp(person.hunger + HUSBANDRY.captureLaborHunger, 0, LIFE.maximumHunger);
      person.task = '修理木柵圈';
      this.log(`${person.id} 號村民消耗 ${HUSBANDRY.repairWood} 木頭修理 ${damaged.id} 號木柵圈。`, 'husbandry', { actorId: person.id, penId: damaged.id, action: 'pen-repair' });
      return true;
    }
    for (const pen of pens) {
      const hungry = this.animals.find(animal => animal.enclosureId === pen.id && animal.health > 0 && animal.hunger > 25 && animal.lastFedMonth !== this.month);
      if (!hungry || this.foodByType().grain < HUSBANDRY.feedGrain || this.storedNutrition() < this.people.length * HUSBANDRY.feedReservePerPerson) continue;
      if (distance(person, pen) > 1) { this.moveToward(person, pen, 1); person.task = '前往木柵圈餵食'; return true; }
      return this.feedAnimal(person, hungry);
    }
    const pen = pens.find(item => this.penHasRoom(item));
    if (!pen || this.foodByType().grain < HUSBANDRY.feedGrain || this.storedNutrition() < this.people.length * HUSBANDRY.feedReservePerPerson || this.rand() >= HUSBANDRY.captureChancePerMonth) return false;
    const target = this.animals.filter(animal => HUSBANDRY.captureChance[animal.species] && animal.health > 0 && animal.enclosureId == null && animal.ledById == null && distance(animal, pen) <= 7 && distance(animal, person) <= 8).sort((a, b) => distance(a, person) - distance(b, person))[0];
    if (!target) return false;
    if (distance(person, target) > HUSBANDRY.captureRadius) {
      person.longTask = { id: ++this.id, type: 'approachAnimal', targetId: target.id, penId: pen.id, x: target.x, y: target.y, createdDay: this.absoluteDay(), expiresDay: this.absoluteDay() + HUSBANDRY.leadTaskDays, status: 'active', progress: 0 };
      person.task = '追蹤活體動物';
      return true;
    }
    this.startCapture(person, target, pen);
    return true;
  },

  startCapture(person, animal, pen) {
    if (!person || !animal || !pen || person.longTask || person.age < SOCIAL.childWorkAgeMonths || person.hunger >= 65 || !HUSBANDRY.captureChance[animal.species] || animal.health <= 0 || animal.enclosureId != null || animal.ledById != null || !this.penHasRoom(pen) || distance(person, animal) > HUSBANDRY.captureRadius || this.foodByType().grain < HUSBANDRY.feedGrain) return false;
    person.hunger = clamp(person.hunger + HUSBANDRY.captureLaborHunger, 0, LIFE.maximumHunger);
    const bait = this.takeFeed(HUSBANDRY.feedGrain);
    this.feedUsedThisMonth += bait;
    if (this.rand() >= HUSBANDRY.captureChance[animal.species]) {
      if (this.rand() < HUSBANDRY.captureInjuryChance) { person.health -= HUSBANDRY.captureInjury; person.injury += HUSBANDRY.captureInjury; }
      this.flee(animal, person);
      this.log(`${person.id} 號村民捕捉 ${animal.id} 號${SPECIES[animal.species].name}失敗，動物逃離。`, 'husbandry', { actorId: person.id, animalId: animal.id, action: 'capture-fail' });
      return false;
    }
    animal.ledById = person.id;
    animal.ledToPenId = pen.id;
    animal.stress = Math.min(100, animal.stress + 15);
    person.longTask = { id: ++this.id, type: 'leadAnimal', targetId: animal.id, penId: pen.id, x: pen.x, y: pen.y, createdDay: this.absoluteDay(), expiresDay: this.absoluteDay() + HUSBANDRY.leadTaskDays, status: 'active', progress: 0 };
    this.log(`${person.id} 號村民活捉 ${animal.id} 號${SPECIES[animal.species].name}，開始牽往木柵圈。`, 'husbandry', { actorId: person.id, animalId: animal.id, penId: pen.id, action: 'capture' });
    return true;
  },

  advanceApproach(person) {
    const task = person.longTask;
    if (task?.type !== 'approachAnimal') return false;
    const animal = this.animals.find(item => item.id === task.targetId && item.health > 0 && item.enclosureId == null && item.ledById == null);
    const pen = this.village.enclosures.find(item => item.id === task.penId && this.penHasRoom(item));
    if (!animal || !pen || distance(animal, pen) > 10 || this.absoluteDay() > task.expiresDay || person.health < 30) { this.cancelLongTask(person, '動物遠離或木柵圈無空間'); return false; }
    task.x = animal.x; task.y = animal.y;
    if (distance(person, animal) > HUSBANDRY.captureRadius) {
      for (let step = 0; step < HUSBANDRY.dailyLeadSteps && distance(person, animal) > HUSBANDRY.captureRadius; step++) this.moveToward(person, animal, 1);
      person.hunger = clamp(person.hunger + ACTIONS.walk.hungerCost, 0, LIFE.maximumHunger);
      person.task = '接近野生動物';
      return true;
    }
    person.longTask = null;
    person.onExpedition = false;
    this.startCapture(person, animal, pen);
    return true;
  },

  advanceLeading(person) {
    const task = person.longTask;
    if (task?.type !== 'leadAnimal') return false;
    const animal = this.animals.find(item => item.id === task.targetId && item.health > 0);
    const pen = this.village.enclosures.find(item => item.id === task.penId);
    if (!animal || !pen || animal.ledById !== person.id || this.absoluteDay() > task.expiresDay || person.health < 25 || person.hunger > 80) {
      if (animal) { animal.ledById = null; animal.ledToPenId = null; }
      this.cancelLongTask(person, '動物或木柵圈不再可用');
      return false;
    }
    if (distance(person, animal) > 1) { this.moveToward(person, animal, 1); person.task = '追上牽引動物'; return true; }
    for (let step = 0; step < HUSBANDRY.dailyLeadSteps; step++) {
      if (distance(animal, pen) === 0) break;
      const before = { x: animal.x, y: animal.y };
      this.moveToward(animal, pen, 1);
      if (animal.x === before.x && animal.y === before.y) break;
      person.x = before.x; person.y = before.y;
    }
    person.hunger = clamp(person.hunger + ACTIONS.walk.hungerCost, 0, LIFE.maximumHunger);
    person.task = '牽引動物';
    if (distance(animal, pen) === 0 && this.penOccupancy(pen) < HUSBANDRY.pen.capacity) {
      animal.enclosureId = pen.id;
      animal.ledById = null; animal.ledToPenId = null;
      person.longTask = null; person.onExpedition = false;
      this.log(`${animal.id} 號${SPECIES[animal.species].name}抵達 ${pen.id} 號木柵圈，開始圈養。`, 'husbandry', { actorId: person.id, animalId: animal.id, penId: pen.id, action: 'enclosed' });
    }
    return true;
  }
};
