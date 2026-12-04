import { ACTIONS, HUSBANDRY, LIFE, PRODUCTION, SOCIAL, SPECIES } from '../../../rules/index.js';
import { clamp, distance } from '../math.js';

export const husbandrySystem = {
  penAt(x, y) { return (this.settlements ? this.allPens() : this.village.enclosures).find(pen => this.penCells(pen).some(cell => cell.x === x && cell.y === y)) || null; },
  penFootprint(site) { return Array.from({ length: 9 }, (_, i) => this.getCell(site.x + i % 3 - 1, site.y + Math.floor(i / 3) - 1)); },
  penCells(pen) { return (pen.cells || [{ x: pen.x, y: pen.y }]).map(position => this.getCell(position.x, position.y)).filter(Boolean); },
  enclosureOf(animal) { return (this.settlements ? this.allPens() : this.village.enclosures).find(pen => pen.id === animal.enclosureId) || null; },
  penOccupancy(pen) { return this.animals.filter(animal => animal.enclosureId === pen.id && animal.health > 0).length; },
  penLoad(pen) { return this.animals.filter(animal => animal.enclosureId === pen.id && animal.health > 0).reduce((sum, animal) => sum + (animal.age < SPECIES[animal.species].maturity ? HUSBANDRY.birthSpace : 1), 0); },
  penCapacity(pen) { return Math.max(1, Math.floor((pen.cells?.length || 9) / 3)); },
  penExpansionSite(pen) {
    for (const edge of pen.cells || []) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const cell = this.getCell(edge.x + dx, edge.y + dy);
      if (!cell || !['grass', 'valley'].includes(cell.terrain) || cell.tree || cell.hazard || cell.barrier || cell.settlement || cell.ownerSettlementId && cell.ownerSettlementId !== this.village.id || this.penAt(cell.x, cell.y) || this.village.fields.some(field => field.x === cell.x && field.y === cell.y) || this.village.houses.some(house => house.x === cell.x && house.y === cell.y) || this.village.penConstruction.some(site => site.x === cell.x && site.y === cell.y)) continue;
      return cell;
    }
    return null;
  },
  startPenExpansion(person, pen) {
    const cell = this.penExpansionSite(pen);
    const { wood, thatch } = HUSBANDRY.expansion.materials;
    if (!cell || this.village.wood < wood || this.village.thatch < thatch || this.village.penConstruction.some(site => site.expansionPenId === pen.id)) return false;
    this.village.wood -= wood; this.village.thatch -= thatch;
    this.village.penConstruction.push({ id: ++this.id, expansionPenId: pen.id, x: cell.x, y: cell.y, progress: 0, work: HUSBANDRY.expansion.work, materials: { wood, thatch }, participants: [], workers: 0, managerId: person.id });
    person.task = '擴建圍欄';
    return true;
  },
  penHasRoom(pen) {
    const reserved = this.animals.filter(animal => animal.ledToPenId === pen.id && animal.health > 0).length;
    const expectedBirths = this.animals.filter(animal => animal.enclosureId === pen.id && animal.pregnant > 0 && animal.health > 0).length * HUSBANDRY.birthSpace;
    return pen.health > 0 && this.penLoad(pen) + reserved + expectedBirths + 1 <= this.penCapacity(pen);
  },
  herdSummary(pen) {
    const herd = this.animals.filter(animal => animal.enclosureId === pen.id && animal.health > 0);
    const speciesComposition = Object.fromEntries(Object.keys(HUSBANDRY.captureChance).map(species => [species, herd.filter(animal => animal.species === species).length]));
    const recent = this.logs.filter(event => event.penId === pen.id);
    const lastBirthTime = recent.find(event => event.action === 'captive-birth')?.month ?? null;
    const lastDeathTime = recent.find(event => event.action === 'captive-death' || event.action === 'slaughter')?.month ?? null;
    const forage = this.penCells(pen).reduce((sum, cell) => sum + cell.plants, 0);
    const feedReserve = this.foodByType().grain;
    const load = this.penLoad(pen);
    const fertile = animal => animal.age >= SPECIES[animal.species].maturity && animal.age < SPECIES[animal.species].maxAge && animal.health > 45;
    const fertileMaleCount = herd.filter(animal => animal.sex === 'm' && fertile(animal)).length;
    const fertileFemaleCount = herd.filter(animal => animal.sex === 'f' && fertile(animal)).length;
    const breedingPair = Object.keys(speciesComposition).some(species => herd.some(animal => animal.species === species && animal.sex === 'm' && fertile(animal)) && herd.some(animal => animal.species === species && animal.sex === 'f' && fertile(animal)));
    const feedShortage = herd.length > 0 && forage < herd.length * HUSBANDRY.minimumForage && feedReserve < herd.length * HUSBANDRY.feedGrain;
    const status = pen.health < HUSBANDRY.pen.health * HUSBANDRY.repairBelowFraction ? 'damaged' : !herd.length ? 'empty' : feedShortage ? 'feed-shortage' : load > this.penCapacity(pen) ? 'overcrowded' : breedingPair ? 'breeding' : 'understocked';
    return { herdId: pen.id, speciesComposition, maleCount: herd.filter(animal => animal.sex === 'm').length, femaleCount: herd.filter(animal => animal.sex === 'f').length, fertileMaleCount, fertileFemaleCount, juvenileCount: herd.filter(animal => !fertile(animal) && animal.age < SPECIES[animal.species].maturity).length, pregnantCount: herd.filter(animal => animal.pregnant > 0).length, averageHealth: herd.length ? herd.reduce((sum, animal) => sum + animal.health, 0) / herd.length : 0, averageStress: herd.length ? herd.reduce((sum, animal) => sum + animal.stress, 0) / herd.length : 0, averageDocility: herd.length ? herd.reduce((sum, animal) => sum + animal.docility, 0) / herd.length : 0, highestGeneration: Math.max(0, ...herd.map(animal => animal.generation)), feedDemand: herd.length * HUSBANDRY.feedGrain, feedReserve, forage, birthCapacity: Math.max(0, this.penCapacity(pen) - load), lastBirthTime, lastDeathTime, populationTrend: lastBirthTime != null && (lastDeathTime == null || lastBirthTime > lastDeathTime) ? 'growing' : lastDeathTime != null ? 'declining' : 'stable', managementGoal: feedShortage ? 'secure-feed' : !herd.length ? 'restock' : !breedingPair ? 'find-mate' : load > this.penCapacity(pen) ? 'reduce-herd' : 'maintain', status };
  },
  captureTarget(pen, person) {
    const residents = this.animals.filter(animal => animal.enclosureId === pen.id && animal.health > 0);
    const viable = residents.filter(animal => animal.age < SPECIES[animal.species].maxAge - SPECIES[animal.species].gestation && animal.health > 45);
    const searchRadius = residents.length ? HUSBANDRY.nearbyPreyRadius * 2 : HUSBANDRY.nearbyPreyRadius;
    const candidates = this.animals.filter(animal => HUSBANDRY.captureChance[animal.species] && animal.health > 45 && animal.enclosureId == null && animal.ledById == null && animal.age >= SPECIES[animal.species].maturity && animal.age < SPECIES[animal.species].maxAge - SPECIES[animal.species].gestation && distance(animal, pen) <= searchRadius && distance(animal, person) <= searchRadius + 2 && !(person.husbandryFailures || []).some(event => event.animalId === animal.id && this.month - event.month < 12));
    if (!residents.length) {
      const pairable = candidates.filter(animal => candidates.some(other => other.species === animal.species && other.sex !== animal.sex));
      return (pairable.length ? pairable : candidates).sort((a, b) => (a.sex === 'f' ? -1 : 1) - (b.sex === 'f' ? -1 : 1) || a.age - b.age || b.docility - a.docility || distance(a, person) - distance(b, person))[0] || null;
    }
    const species = viable[0]?.species;
    if (!species || viable.some(animal => animal.species === species && animal.sex === 'f') && viable.some(animal => animal.species === species && animal.sex === 'm')) return null;
    const missingSex = viable.some(animal => animal.species === species && animal.sex === 'f') ? 'm' : 'f';
    return candidates.filter(animal => animal.species === species && animal.sex === missingSex).sort((a, b) => a.age - b.age || b.docility - a.docility || distance(a, person) - distance(b, person))[0] || null;
  },
  penRestockProspect(pen) {
    if (this.foodByType().grain < HUSBANDRY.feedGrain || this.storedNutrition() < this.residents(this.village).length * HUSBANDRY.feedReservePerPerson || this.penCells(pen).reduce((sum, cell) => sum + cell.plants, 0) < HUSBANDRY.minimumForage) return false;
    const local = this.animals.filter(animal => HUSBANDRY.captureChance[animal.species] && animal.enclosureId == null && animal.ledById == null && animal.health > 45 && animal.age >= SPECIES[animal.species].maturity && animal.age < SPECIES[animal.species].maxAge - SPECIES[animal.species].gestation && distance(animal, pen) <= HUSBANDRY.nearbyPreyRadius);
    return Object.keys(HUSBANDRY.captureChance).some(species => local.some(animal => animal.species === species && animal.sex === 'f') && local.some(animal => animal.species === species && animal.sex === 'm'));
  },

  findPenSite(person = null, requirePrey = false) {
    const searchRadius = person ? Math.min(HUSBANDRY.siteRadius, 5) : HUSBANDRY.siteRadius;
    const candidates = this.nearbyCells(this.village, searchRadius, cell => ['grass', 'valley'].includes(cell.terrain) && !cell.hazard && !cell.tree && !cell.settlement && distance(cell, this.village) > 2 && (!person || distance(person, cell) <= 5) && this.penFootprint(cell).every(tile => tile && tile.terrain !== 'water' && !tile.hazard && !tile.settlement && !this.village.enclosures.some(pen => this.penCells(pen).some(existing => existing.x === tile.x && existing.y === tile.y)) && !this.village.penConstruction.some(site => distance(site, tile) <= 2) && !this.village.houses.some(house => house.x === tile.x && house.y === tile.y) && !this.village.construction.some(site => site.x === tile.x && site.y === tile.y) && !this.village.fields.some(field => field.x === tile.x && field.y === tile.y)));
    const nearbyPrey = cell => this.animals.filter(animal => HUSBANDRY.captureChance[animal.species] && animal.health > 45 && animal.age < SPECIES[animal.species].maxAge - SPECIES[animal.species].gestation && distance(animal, cell) <= HUSBANDRY.nearbyPreyRadius).length;
    const local = candidates.filter(cell => this.penFootprint(cell).every(tile => !tile.ownerSettlementId || tile.ownerSettlementId === this.village.id));
    const viable = requirePrey ? local.filter(cell => nearbyPrey(cell) >= HUSBANDRY.minimumLocalPrey && this.penFootprint(cell).reduce((sum, tile) => sum + tile.plants, 0) >= HUSBANDRY.minimumForage) : local;
    const grass = viable.filter(cell => cell.terrain === 'grass');
    const preferred = grass.length ? grass : viable;
    const hasPair = cell => Object.keys(HUSBANDRY.captureChance).some(species => {
      const nearby = this.animals.filter(animal => animal.species === species && animal.health > 45 && animal.age < SPECIES[species].maxAge - SPECIES[species].gestation && distance(animal, cell) <= HUSBANDRY.nearbyPreyRadius);
      return nearby.some(animal => animal.sex === 'f') && nearby.some(animal => animal.sex === 'm');
    });
    const pairAt = new Map(preferred.map(cell => [cell, hasPair(cell)]));
    const preyAt = new Map(preferred.map(cell => [cell, nearbyPrey(cell)]));
    preferred.sort((a, b) => Number(pairAt.get(b)) - Number(pairAt.get(a)) || preyAt.get(b) - preyAt.get(a) || distance(a, this.village) - distance(b, this.village));
    return preferred.find(cell => this.pathStep(this.village, cell)) || null;
  },

  startPenConstruction(person) {
    const lastLoss = this.logs.find(event => (event.action === 'pen-destroyed' || event.action === 'pen-abandoned') && (!event.settlementId || event.settlementId === this.village.id));
    const cooldown = lastLoss?.action === 'pen-abandoned' ? PRODUCTION.husbandry.emptyPastureCooldownMonths : HUSBANDRY.rebuildCooldownMonths;
    if (lastLoss && this.month - lastLoss.month < cooldown) return false;
    if (person.age < SOCIAL.childWorkAgeMonths || person.hunger >= ACTIONS.buildShelter.maximumWorkerHunger || this.village.enclosures.length + this.village.penConstruction.length >= Math.max(2, Math.ceil(this.residents(this.village).length / 3)) || this.storedNutrition() < this.residents(this.village).length * HUSBANDRY.penBuildFoodReserve || this.animals.filter(animal => ['deer', 'boar'].includes(animal.species) && animal.health > 0).length < HUSBANDRY.penBuildAnimalMinimum) return false;
    const site = this.findPenSite(person, true);
    if (!site || distance(person, site) > 5 || Object.entries(HUSBANDRY.pen.materials).some(([kind, amount]) => this.village[kind] < amount)) return false;
    for (const [kind, amount] of Object.entries(HUSBANDRY.pen.materials)) this.village[kind] -= amount;
    this.village.penConstruction.push({ id: ++this.id, x: site.x, y: site.y, progress: 0, work: HUSBANDRY.pen.work, materials: { ...HUSBANDRY.pen.materials }, expectedBenefit: HUSBANDRY.pen.capacity, participants: [], workers: 0, managerId: person.id });
    person.hunger = clamp(person.hunger + ACTIONS.buildShelter.hungerCost, 0, LIFE.maximumHunger);
    person.task = '籌建木柵圈';
    this.log(`${person.id} 號村民在 (${site.x}, ${site.y}) 投入木頭與茅草，開始建造木柵圈。`, 'husbandry', { actorId: person.id, action: 'pen-start', x: site.x, y: site.y });
    return true;
  },

  finishPenConstruction() {
    const done = this.village.penConstruction.filter(site => site.progress >= (site.work || HUSBANDRY.pen.work));
    this.village.penConstruction = this.village.penConstruction.filter(site => site.progress < (site.work || HUSBANDRY.pen.work));
    for (const site of done) {
      if (site.expansionPenId) {
        const pen = this.village.enclosures.find(item => item.id === site.expansionPenId);
        const cell = this.getCell(site.x, site.y);
        if (pen && cell && !this.penAt(cell.x, cell.y) && !cell.barrier) {
          pen.cells.push({ x: cell.x, y: cell.y });
          pen.lastExpansionMonth = this.month;
          this.markTopologyChanged();
          cell.landUse = 'pasture'; cell.ownerSettlementId = this.village.id; cell.landPreparation = Math.max(cell.landPreparation || 0, 60);
          this.log(`${this.village.name}擴建了圍欄 #${pen.id}，目前容量 ${this.penCapacity(pen)}。`, 'husbandry', { action: 'pen-expanded', penId: pen.id, x: cell.x, y: cell.y });
        } else { this.village.wood += site.materials.wood; this.village.thatch += site.materials.thatch; }
        continue;
      }
      this.village.enclosures.push({ id: site.id, x: site.x, y: site.y, entranceX: site.x, entranceY: site.y, cells: this.penFootprint(site).map(cell => ({ x: cell.x, y: cell.y })), health: HUSBANDRY.pen.health, managerId: site.managerId, breedingGoal: 'docility', builtMonth: this.month, emptySinceMonth: this.month, ownerId: this.village.polityId, managingSettlementId: this.village.id, lastUsedTime: this.month, lastMaintainedTime: this.month, condition: 100, occupancy: 0, abandonmentStatus: 'managed', repairCost: 0, reuseValue: this.penFootprint(site).length * 5 });
      for (const cell of this.penFootprint(site)) { cell.landPreparation = Math.max(cell.landPreparation || 0, 55); cell.landUse = 'pasture'; cell.ownerSettlementId = this.village.id; }
      this.log(`(${site.x}, ${site.y}) 的木柵圈完工，可容納 ${HUSBANDRY.pen.capacity} 隻動物。`, 'husbandry', { action: 'pen-complete', penId: site.id, x: site.x, y: site.y });
    }
  },

  updatePens() {
    for (const pen of this.village.enclosures) {
      if (this.penOccupancy(pen)) pen.emptySinceMonth = null;
      else if (pen.emptySinceMonth == null) pen.emptySinceMonth = this.month;
      pen.health -= HUSBANDRY.pen.wear;
      const hazards = this.penCells(pen).map(cell => cell.hazard);
      if (hazards.includes('fire')) pen.health -= 35;
      if (hazards.includes('flood')) pen.health -= 20;
      if (this.weather === 'storm') pen.health -= 2;
    }
    const destroyed = this.village.enclosures.filter(pen => pen.health <= 0);
    for (const pen of destroyed) {
      const manager = this.people.find(person => person.id === pen.managerId);
      if (manager) (manager.husbandryFailures ||= []).push({ kind: 'pen-destroyed', penId: pen.id, month: this.month });
      for (const animal of this.animals) if (animal.enclosureId === pen.id || animal.ledToPenId === pen.id) {
        this.log(`${animal.id} 號動物因圍欄損毀離開圈養。`, 'husbandry', { action: 'captive-exit', animalId: animal.id, penId: pen.id, cause: 'pen-destroyed' });
        animal.enclosureId = null; animal.ledToPenId = null; animal.ledById = null;
      }
      this.log(`${pen.id} 號木柵圈損毀，圈內動物回到野外。`, 'husbandry', { action: 'pen-destroyed', penId: pen.id });
    }
    const abandoned = this.village.enclosures.filter(pen => pen.health > 0 && pen.emptySinceMonth != null && this.month - pen.emptySinceMonth >= HUSBANDRY.abandonAfterEmptyMonths && !this.penRestockProspect(pen));
    for (const pen of abandoned) {
      const manager = this.people.find(person => person.id === pen.managerId);
      if (manager) (manager.husbandryFailures ||= []).push({ kind: 'pen-abandoned', penId: pen.id, month: this.month });
      this.log(`${pen.id} 號木柵圈長期空置，缺少可配對動物或飼料，村民停止維護。`, 'husbandry', { action: 'pen-abandoned', penId: pen.id, reason: 'no-breeding-prospect' });
    }
    const abandonedIds = new Set(abandoned.map(pen => pen.id));
    this.village.enclosures = this.village.enclosures.filter(pen => pen.health > 0 && !abandonedIds.has(pen.id));
    for (const person of this.residents(this.village)) if (person.longTask?.type === 'carePen' && !this.village.enclosures.some(pen => pen.id === person.longTask.penId)) this.cancelLongTask(person, '圍欄已不存在');
  },

  slaughterAnimal(person, animal) {
    const pen = this.enclosureOf(animal);
    if (!pen || animal.health <= 0 || animal.age < SPECIES[animal.species].maturity || distance(person, animal) > 1 || this.storageCapacity() - this.totalFood() < 1) return false;
    const herd = this.animals.filter(item => item.enclosureId === pen.id && item.health > 0);
    const remaining = herd.filter(item => item !== animal);
    const hasPair = species => remaining.some(item => item.species === species && item.sex === 'f' && item.age >= SPECIES[species].maturity && item.age < SPECIES[species].maxAge) && remaining.some(item => item.species === species && item.sex === 'm' && item.age >= SPECIES[species].maturity && item.age < SPECIES[species].maxAge);
    if (herd.length <= 2 || !hasPair(animal.species)) return false;
    const produced = HUSBANDRY.slaughterYield[animal.species] * Math.min(1, Math.max(0.3, animal.health / LIFE.maximumHealth));
    const stored = this.storeFood('meat', produced, { animalId: animal.id, penId: pen.id });
    this.village.livestockNutritionThisMonth = (this.village.livestockNutritionThisMonth || 0) + stored * 24;
    this.village.husbandryLaborThisMonth = (this.village.husbandryLaborThisMonth || 0) + 1;
    animal.health = 0;
    this.animals = this.animals.filter(item => item !== animal);
    this.animalDeathsThisMonth[animal.species] = (this.animalDeathsThisMonth[animal.species] || 0) + 1;
    person.hunger = clamp(person.hunger + HUSBANDRY.slaughterHunger, 0, LIFE.maximumHunger);
    person.task = '屠宰圈養動物';
    this.log(`${person.id} 屠宰圍欄 #${pen.id} 的${SPECIES[animal.species].name} #${animal.id}，取得 ${stored.toFixed(1)} 份肉。`, 'husbandry', { action: 'slaughter', actorId: person.id, animalId: animal.id, penId: pen.id, produced, stored, wasted: produced - stored });
    return true;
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
    if (!pen || distance(person, pen) > 1 || animal.lastFedMonth === this.month || this.storedNutrition() < this.residents(this.village).length * HUSBANDRY.feedReservePerPerson) return false;
    if (this.foodByType().grain < HUSBANDRY.feedGrain) return false;
    const taken = this.takeFeed(HUSBANDRY.feedGrain);
    if (taken < HUSBANDRY.feedGrain - 0.0001) throw new Error('Feed reservation failed');
    animal.lastFedMonth = this.month;
    animal.hunger = clamp(animal.hunger - HUSBANDRY.feedHungerRelief, 0, LIFE.maximumHunger);
    animal.familiarity[person.id] = Math.min(100, (animal.familiarity[person.id] || 0) + HUSBANDRY.familiarityGainOnFeed);
    animal.stress = Math.max(0, animal.stress - HUSBANDRY.stressRecovery - Math.max(0, animal.familiarity[person.id]) / 25);
    person.hunger = clamp(person.hunger + 1, 0, LIFE.maximumHunger);
    person.task = '餵養圈養動物';
    this.feedUsedThisMonth += taken;
    this.village.husbandryFoodInputThisMonth = (this.village.husbandryFoodInputThisMonth || 0) + taken * 9;
    this.village.husbandryLaborThisMonth = (this.village.husbandryLaborThisMonth || 0) + 1;
    return true;
  },

  advancePenCare(person) {
    const task = person.longTask;
    if (task?.type !== 'carePen') return false;
    const pen = this.village.enclosures.find(item => item.id === task.penId);
    if (!pen || this.absoluteDay() > task.expiresDay) { this.cancelLongTask(person, '圍欄照護無法完成'); return false; }
    if (distance(person, pen) > 1) {
      this.moveToward(person, pen, 1);
      person.hunger = clamp(person.hunger + ACTIONS.walk.hungerCost, 0, LIFE.maximumHunger);
      person.task = '前往圍欄照護';
      return true;
    }
    person.longTask = null;
    person.onExpedition = false;
    if (task.kind === 'repair' && pen.health < HUSBANDRY.pen.health * HUSBANDRY.repairBelowFraction && this.village.wood >= HUSBANDRY.repairWood) return this.repairPen(person, pen);
    if (task.kind === 'feed') {
      const animal = this.animals.find(item => item.id === task.animalId && item.enclosureId === pen.id && item.health > 0);
      if (animal) return this.feedAnimal(person, animal);
    }
    if (task.kind === 'slaughter') {
      const animal = this.animals.find(item => item.id === task.animalId && item.enclosureId === pen.id && item.health > 0);
      if (animal && distance(person, animal) > 1) { person.longTask = task; this.moveToward(person, animal, 1); person.hunger = clamp(person.hunger + ACTIONS.walk.hungerCost, 0, LIFE.maximumHunger); return true; }
      if (animal) return this.slaughterAnimal(person, animal);
    }
    return false;
  },

  repairPen(person, pen) {
    if (distance(person, pen) > 1 || pen.health <= 0 || this.village.wood < HUSBANDRY.repairWood) return false;
    this.village.wood -= HUSBANDRY.repairWood;
    this.village.husbandryLaborThisMonth = (this.village.husbandryLaborThisMonth || 0) + 1;
    pen.health = Math.min(HUSBANDRY.pen.health, pen.health + HUSBANDRY.repairHealth);
    pen.lastMaintainedTime = this.month;
    person.hunger = clamp(person.hunger + HUSBANDRY.captureLaborHunger, 0, LIFE.maximumHunger);
    person.task = '修理木柵圈';
    this.log(`${person.id} 號村民消耗 ${HUSBANDRY.repairWood} 木頭修理 ${pen.id} 號木柵圈。`, 'husbandry', { actorId: person.id, penId: pen.id, action: 'pen-repair' });
    return true;
  },

  manageHusbandry(person) {
    if (person.longTask || person.plan || person.age < SOCIAL.childWorkAgeMonths) return false;
    const pens = this.village.enclosures.filter(pen => pen.health > 0);
    const productive = pens.filter(pen => this.penOccupancy(pen) >= 2);
    const vacant = pens.filter(pen => this.penOccupancy(pen) === 0);
    const crowded = pens.find(pen => this.penLoad(pen) + this.animals.filter(animal => animal.enclosureId === pen.id && animal.pregnant > 0).length * HUSBANDRY.birthSpace >= this.penCapacity(pen) * PRODUCTION.husbandry.expansionWarningRatio && this.month - (pen.lastExpansionMonth ?? -99) >= PRODUCTION.husbandry.expansionCooldownMonths && this.penCells(pen).reduce((sum, cell) => sum + cell.plants, 0) >= HUSBANDRY.minimumForage && !this.village.penConstruction.some(site => site.expansionPenId === pen.id));
    if (crowded && this.startPenExpansion(person, crowded)) return true;
    const expansionUseful = !pens.length || productive.some(pen => this.penLoad(pen) >= this.penCapacity(pen) - 0.5) && vacant.length < 2;
    if (!this.village.penConstruction.length && expansionUseful && pens.length < Math.max(2, Math.ceil(this.residents(this.village).length / 3)) && this.rand() < HUSBANDRY.penBuildChance && this.startPenConstruction(person)) return true;
    const damaged = pens.find(pen => pen.health < HUSBANDRY.pen.health * HUSBANDRY.repairBelowFraction && this.village.wood >= HUSBANDRY.repairWood && (this.penOccupancy(pen) || this.penRestockProspect(pen) && this.captureTarget(pen, person)) && !this.people.some(other => other.longTask?.type === 'carePen' && other.longTask.kind === 'repair' && other.longTask.penId === pen.id));
    if (damaged) {
      if (distance(person, damaged) > 1) { person.longTask = { id: ++this.id, type: 'carePen', kind: 'repair', penId: damaged.id, x: damaged.x, y: damaged.y, createdDay: this.absoluteDay(), expiresDay: this.absoluteDay() + HUSBANDRY.leadTaskDays, status: 'active', progress: 0 }; person.onExpedition = true; person.task = '前往修理木柵圈'; return true; }
      return this.repairPen(person, damaged);
    }
    // Move a surplus animal to an understocked pen before converting it to meat.
    const destination = pens.find(pen => this.penOccupancy(pen) < 2 && this.penHasRoom(pen));
    if (destination) {
      const resident = this.animals.find(animal => animal.enclosureId === destination.id && animal.health > 0);
      const donor = pens.filter(pen => pen.id !== destination.id && this.penOccupancy(pen) >= 3).flatMap(pen => {
        const herd = this.animals.filter(animal => animal.enclosureId === pen.id && animal.health > 0);
        return herd.filter(animal => animal.age >= SPECIES[animal.species].maturity && (!resident || animal.species === resident.species && animal.sex !== resident.sex) && herd.some(other => other !== animal && other.species === animal.species && other.sex === 'm' && other.age >= SPECIES[other.species].maturity) && herd.some(other => other !== animal && other.species === animal.species && other.sex === 'f' && other.age >= SPECIES[other.species].maturity));
      })[0];
      if (donor && destination.health > 30 && this.herdSummary(destination).forage >= HUSBANDRY.minimumForage && !donor.ledById) {
        const sourcePenId = donor.enclosureId;
        donor.enclosureId = null;
        donor.ledById = person.id; donor.ledToPenId = destination.id;
        person.longTask = { id: ++this.id, type: 'leadAnimal', targetId: donor.id, sourcePenId, penId: destination.id, x: destination.x, y: destination.y, createdDay: this.absoluteDay(), expiresDay: this.absoluteDay() + HUSBANDRY.leadTaskDays, status: 'active', progress: 0 };
        person.onExpedition = true; person.task = '轉移圈養動物';
        this.log(`${person.id} 號村民將動物 #${donor.id} 轉往圍欄 #${destination.id}。`, 'husbandry', { action: 'herd-transfer', actorId: person.id, animalId: donor.id, penId: destination.id });
        return true;
      }
    }
    for (const pen of pens) {
      const hungry = this.animals.find(animal => animal.enclosureId === pen.id && animal.health > 0 && animal.hunger > 25 && animal.lastFedMonth !== this.month);
      if (!hungry || this.people.some(other => other.longTask?.type === 'carePen' && other.longTask.kind === 'feed' && other.longTask.animalId === hungry.id) || this.foodByType().grain < HUSBANDRY.feedGrain || this.storedNutrition() < this.residents(this.village).length * HUSBANDRY.feedReservePerPerson) continue;
      if (distance(person, pen) > 1) { person.longTask = { id: ++this.id, type: 'carePen', kind: 'feed', penId: pen.id, animalId: hungry.id, x: pen.x, y: pen.y, createdDay: this.absoluteDay(), expiresDay: this.absoluteDay() + HUSBANDRY.leadTaskDays, status: 'active', progress: 0 }; person.onExpedition = true; person.task = '前往木柵圈餵食'; return true; }
      return this.feedAnimal(person, hungry);
    }
    for (const pen of pens) {
      const herd = this.animals.filter(animal => animal.enclosureId === pen.id && animal.health > 0);
      const spare = [...herd].sort((a, b) => a.docility - b.docility).find(animal => animal.age >= SPECIES[animal.species].maturity && herd.length > 2 && (this.penLoad(pen) >= this.penCapacity(pen) || animal.age > SPECIES[animal.species].maxAge * 0.8 || this.penLoad(pen) >= this.penCapacity(pen) * 0.7 && (this.village.production?.reserveDays ?? 0) < PRODUCTION.foodReserveDays.stable) && !this.people.some(other => other.longTask?.type === 'carePen' && other.longTask.kind === 'slaughter' && other.longTask.animalId === animal.id) && herd.some(other => other !== animal && other.species === animal.species && other.sex === 'm' && other.age >= SPECIES[other.species].maturity && other.age < SPECIES[other.species].maxAge) && herd.some(other => other !== animal && other.species === animal.species && other.sex === 'f' && other.age >= SPECIES[other.species].maturity && other.age < SPECIES[other.species].maxAge));
      if (!spare || this.storageCapacity() - this.totalFood() < 1) continue;
      if (distance(person, spare) > 1) { person.longTask = { id: ++this.id, type: 'carePen', kind: 'slaughter', penId: pen.id, animalId: spare.id, x: pen.x, y: pen.y, createdDay: this.absoluteDay(), expiresDay: this.absoluteDay() + HUSBANDRY.leadTaskDays, status: 'active', progress: 0 }; person.onExpedition = true; person.task = '前往圍欄管理族群'; return true; }
      if (this.slaughterAnimal(person, spare)) return true;
    }
    const pen = pens.find(item => this.penHasRoom(item) && this.herdSummary(item).forage >= HUSBANDRY.minimumForage && this.captureTarget(item, person));
    const needsMate = pen && this.penOccupancy(pen) === 1;
    if (!pen || this.herdSummary(pen).forage < HUSBANDRY.minimumForage || this.foodByType().grain < HUSBANDRY.feedGrain || this.storedNutrition() < this.residents(this.village).length * HUSBANDRY.feedReservePerPerson || !needsMate && this.rand() >= HUSBANDRY.captureChancePerMonth) return false;
    const target = this.captureTarget(pen, person);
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
    const chance = clamp(HUSBANDRY.captureChance[animal.species] + (animal.familiarity[person.id] || 0) / 1000, 0.05, 0.9);
    animal.familiarity[person.id] = Math.max(-100, (animal.familiarity[person.id] || 0) - HUSBANDRY.familiarityLossOnCapture);
    if (this.rand() >= chance) {
      (person.husbandryFailures ||= []).push({ kind: 'capture', animalId: animal.id, month: this.month });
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
    if (!animal || !pen || distance(animal, pen) > HUSBANDRY.nearbyPreyRadius + 2 || this.absoluteDay() > task.expiresDay || person.health < 30) { this.cancelLongTask(person, '動物遠離或木柵圈無空間'); return false; }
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
      const personBefore = { x: person.x, y: person.y };
      person.x = before.x; person.y = before.y;
      this.updateSpatialIndex(person, personBefore.x, personBefore.y);
    }
    person.hunger = clamp(person.hunger + ACTIONS.walk.hungerCost, 0, LIFE.maximumHunger);
    person.task = '牽引動物';
    if (distance(animal, pen) === 0 && this.penOccupancy(pen) < this.penCapacity(pen)) {
      animal.enclosureId = pen.id;
      animal.ledById = null; animal.ledToPenId = null;
      person.longTask = null; person.onExpedition = false;
      this.log(`${animal.id} 號${SPECIES[animal.species].name}抵達 ${pen.id} 號木柵圈，開始圈養。`, 'husbandry', { actorId: person.id, animalId: animal.id, penId: pen.id, action: 'enclosed' });
    }
    return true;
  }
};
